import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { levelFromXp } from "@duoverse/engine";
import type { AppContext } from "../context";
import { unauthorized } from "../lib/errors";
import { verifyPassword } from "../lib/crypto";
import { parse } from "../lib/validate";
import { requireUser, SESSION_COOKIE } from "./auth";
import { dissolveDuo, getActiveDuo, partnerOf } from "./duo";

const profileSchema = z.object({ displayName: z.string().trim().min(2).max(32).optional(), bio: z.string().max(280).optional() });
const avatarSchema = z.object({
  glyph: z.string().min(1).max(8).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  frame: z.enum(["round", "squircle", "hex"]).optional(),
});
const prefsSchema = z.object({
  locale: z.enum(["fr", "en"]).optional(),
  notifyInvites: z.boolean().optional(),
  notifyTurn: z.boolean().optional(),
  notifyPartnerOnline: z.boolean().optional(),
  notifyWorld: z.boolean().optional(),
  quietStart: z.number().int().min(0).max(23).nullable().optional(),
  quietEnd: z.number().int().min(0).max(23).nullable().optional(),
  reducedMotion: z.boolean().optional(),
});
const privacySchema = z.object({ showPresence: z.boolean().optional(), aiConsent: z.boolean().optional() });

export function meRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get("/api/me", async (req) => {
    const userId = requireUser(req);
    const user = await ctx.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { profile: true, avatar: true, preferences: true, privacy: true },
    });
    const duo = await getActiveDuo(ctx, userId);
    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        createdAt: user.createdAt,
        bio: user.profile?.bio ?? "",
        xp: user.profile?.xp ?? 0,
        level: levelFromXp(user.profile?.xp ?? 0),
        avatar: user.avatar,
        preferences: user.preferences,
        privacy: user.privacy,
      },
      duo: duo ? { id: duo.id, name: duo.name, partnerId: partnerOf(duo, userId) } : null,
    };
  });

  app.patch("/api/me/profile", async (req) => {
    const userId = requireUser(req);
    const data = parse(profileSchema, req.body);
    await ctx.prisma.$transaction([
      ...(data.displayName ? [ctx.prisma.user.update({ where: { id: userId }, data: { displayName: data.displayName } })] : []),
      ...(data.bio !== undefined ? [ctx.prisma.userProfile.update({ where: { userId }, data: { bio: data.bio } })] : []),
    ]);
    return { ok: true };
  });

  app.patch("/api/me/avatar", async (req) => {
    const userId = requireUser(req);
    const data = parse(avatarSchema, req.body);
    const avatar = await ctx.prisma.avatar.update({ where: { userId }, data });
    return { avatar };
  });

  app.patch("/api/me/preferences", async (req) => {
    const userId = requireUser(req);
    const preferences = await ctx.prisma.userPreferences.update({ where: { userId }, data: parse(prefsSchema, req.body) });
    return { preferences };
  });

  app.patch("/api/me/privacy", async (req) => {
    const userId = requireUser(req);
    const privacy = await ctx.prisma.privacySettings.update({ where: { userId }, data: parse(privacySchema, req.body) });
    return { privacy };
  });

  /** GDPR: export of the user's personal data. */
  app.get("/api/me/export", async (req, reply) => {
    const userId = requireUser(req);
    const user = await ctx.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        profile: true,
        avatar: true,
        preferences: true,
        privacy: true,
        memberships: { include: { duo: { select: { id: true, name: true, createdAt: true, status: true } } } },
        messages: { select: { body: true, createdAt: true, duoId: true } },
        participants: { select: { sessionId: true, seat: true, role: true, joinedAt: true } },
        notifications: true,
      },
    });
    const { passwordHash: _ph, ...safe } = user;
    reply.header("Content-Disposition", 'attachment; filename="duoverse-export.json"');
    return { exportedAt: new Date().toISOString(), data: safe };
  });

  /**
   * Account deletion. Shared-data policy:
   * - an active duo is dissolved first (partner notified);
   * - messages & game history are kept for the remaining partner but anonymized (sender -> null);
   * - when no member account remains, the whole duo (world, wallet, history) is deleted.
   */
  app.delete("/api/me", async (req, reply) => {
    const userId = requireUser(req);
    const { password } = parse(z.object({ password: z.string() }), req.body);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(password, user.passwordHash))) throw unauthorized("Mot de passe incorrect.");
    const duo = await getActiveDuo(ctx, userId);
    if (duo) {
      const partnerId = partnerOf(duo, userId);
      await dissolveDuo(ctx, duo.id);
      if (partnerId) await ctx.notifier.notify(partnerId, "duo", "Duo dissous", "Ton ou ta partenaire a supprimé son compte. Ton historique reste disponible.", "/");
    }
    const duoIds = (await ctx.prisma.duoMembership.findMany({ where: { userId } })).map((m) => m.duoId);
    await ctx.prisma.user.delete({ where: { id: userId } });
    for (const duoId of duoIds) {
      const remaining = await ctx.prisma.duoMembership.count({ where: { duoId } });
      if (remaining === 0) await ctx.prisma.duo.delete({ where: { id: duoId } }).catch(() => undefined);
    }
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });
}
