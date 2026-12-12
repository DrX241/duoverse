import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context";
import { conflict, unauthorized } from "../lib/errors";
import { hashPassword, randomToken, sha256, signTicket, verifyPassword } from "../lib/crypto";
import { parse } from "../lib/validate";

export const SESSION_COOKIE = "dv_session";
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

declare module "fastify" {
  interface FastifyRequest {
    userId: string | null;
  }
}

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("adresse e-mail invalide").max(254),
  password: z.string().min(8, "8 caractères minimum").max(200),
  displayName: z.string().trim().min(2, "2 caractères minimum").max(32),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase(), password: z.string().max(200) });

export async function createUser(ctx: AppContext, input: z.infer<typeof registerSchema>) {
  const existing = await ctx.prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw conflict("Un compte existe déjà avec cette adresse.", "EMAIL_TAKEN");
  const glyphs = ["🦊", "🐼", "🦉", "🐙", "🦄", "🐯", "🐸", "🐧", "🦁", "🐨"];
  return ctx.prisma.user.create({
    data: {
      email: input.email,
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
      profile: { create: {} },
      avatar: { create: { glyph: glyphs[Math.floor(Math.random() * glyphs.length)] } },
      preferences: { create: {} },
      privacy: { create: {} },
    },
  });
}

async function startSession(ctx: AppContext, req: FastifyRequest, reply: FastifyReply, userId: string) {
  const token = randomToken();
  await ctx.prisma.authSession.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: req.headers["user-agent"]?.slice(0, 200),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: ctx.config.COOKIE_SECURE,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function resolveUserId(ctx: AppContext, token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const session = await ctx.prisma.authSession.findUnique({ where: { tokenHash: sha256(token) } });
  if (!session || session.expiresAt < new Date()) return null;
  return session.userId;
}

export function requireUser(req: FastifyRequest): string {
  if (!req.userId) throw unauthorized();
  return req.userId;
}

export function authRoutes(app: FastifyInstance, ctx: AppContext) {
  app.decorateRequest("userId", null);
  app.addHook("onRequest", async (req) => {
    req.userId = await resolveUserId(ctx, req.cookies[SESSION_COOKIE]);
  });

  const authRate = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };

  app.post("/api/auth/register", authRate, async (req, reply) => {
    const input = parse(registerSchema, req.body);
    const user = await createUser(ctx, input);
    await startSession(ctx, req, reply, user.id);
    return { user: { id: user.id, email: user.email, displayName: user.displayName } };
  });

  app.post("/api/auth/login", authRate, async (req, reply) => {
    const input = parse(loginSchema, req.body);
    const user = await ctx.prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !(await verifyPassword(input.password, user.passwordHash)))
      throw unauthorized("E-mail ou mot de passe incorrect.");
    await startSession(ctx, req, reply, user.id);
    return { user: { id: user.id, email: user.email, displayName: user.displayName } };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await ctx.prisma.authSession.deleteMany({ where: { tokenHash: sha256(token) } });
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  /** Short-lived ticket (60s) used to open the realtime connection. */
  app.get("/api/auth/ticket", async (req) => {
    const uid = requireUser(req);
    return { ticket: signTicket(ctx.config.SESSION_SECRET, { uid, exp: Date.now() + 60_000 }) };
  });
}
