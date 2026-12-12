import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { Server as IOServer } from "socket.io";
import type { PrismaClient } from "@prisma/client";
import type { Config } from "./config";
import type { AppContext } from "./context";
import { HttpError } from "./lib/errors";
import { createPrisma } from "./db";
import { Presence } from "./realtime/presence";
import { setupSockets } from "./realtime/socket";
import { Notifier, notificationRoutes } from "./modules/notifications";
import { authRoutes } from "./modules/auth";
import { duoRoutes } from "./modules/duo";
import { meRoutes } from "./modules/me";
import { chatRoutes } from "./modules/chat";
import { worldRoutes } from "./modules/world";
import { SessionManager } from "./games/session-manager";
import { gameRoutes, syncCatalog } from "./games/routes";

export interface BuiltApp {
  app: FastifyInstance;
  ctx: AppContext;
  close(): Promise<void>;
}

export async function buildApp(config: Config, opts: { prisma?: PrismaClient; logger?: boolean } = {}): Promise<BuiltApp> {
  const app = Fastify({
    logger: opts.logger === false ? false : { level: config.LOG_LEVEL },
    trustProxy: true,
    bodyLimit: 256 * 1024,
  });
  const origins = config.WEB_ORIGIN.split(",").map((s) => s.trim());
  const corsOrigin = (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => {
    // Same-origin (proxied) requests have no Origin header. In development, allow LAN devices (phone testing).
    if (!origin || origins.includes(origin) || (config.NODE_ENV !== "production" && /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)))
      return cb(null, true);
    cb(null, false);
  };

  await app.register(cookie);
  await app.register(cors, { origin: corsOrigin, credentials: true });
  await app.register(rateLimit, { global: false });

  const prisma = opts.prisma ?? createPrisma();
  const io = new IOServer(app.server, {
    cors: { origin: corsOrigin, credentials: true },
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });

  const ctx = { config, prisma, io, log: app.log, presence: new Presence() } as AppContext;
  ctx.notifier = new Notifier(prisma, io);
  ctx.sessions = new SessionManager(ctx);

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: { code: err.code, message: err.message } });
    if ((err as any).statusCode === 429) return reply.status(429).send({ error: { code: "RATE_LIMITED", message: "Trop de tentatives, réessaie dans une minute." } });
    if ((err as any).validation) return reply.status(400).send({ error: { code: "VALIDATION", message: err.message } });
    req.log.error(err);
    return reply.status(500).send({ error: { code: "INTERNAL", message: "Erreur interne du serveur." } });
  });

  // Liveness only: polled by the host and the keep-alive job, so it must not wake a
  // scale-to-zero database (Neon free tier bills compute hours).
  app.get("/api/health", async () => ({ ok: true, time: new Date().toISOString() }));
  // Readiness, including the database. For manual checks.
  app.get("/api/health/db", async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, db: true, time: new Date().toISOString() };
  });

  authRoutes(app, ctx);
  meRoutes(app, ctx);
  duoRoutes(app, ctx);
  gameRoutes(app, ctx);
  chatRoutes(app, ctx);
  worldRoutes(app, ctx);
  notificationRoutes(app, ctx);
  setupSockets(io, ctx);

  await syncCatalog(ctx);
  await ctx.sessions.recoverAfterRestart();

  return {
    app,
    ctx,
    async close() {
      await ctx.sessions.shutdown();
      io.close();
      await app.close();
      if (!opts.prisma) await prisma.$disconnect();
    },
  };
}
