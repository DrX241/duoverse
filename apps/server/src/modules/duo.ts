import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ACHIEVEMENTS, levelFromXp, ServerEvents, computeDayStreak } from "@duoverse/engine";
import { rooms, type AppContext } from "../context";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { invitationCode } from "../lib/crypto";
import { parse } from "../lib/validate";
import { requireUser } from "./auth";

export const WELCOME_COINS = 150;
const INVITATION_TTL_MS = 7 * 24 * 3600 * 1000;

/** The user's active duo with both members, or null. */
export async function getActiveDuo(ctx: AppContext, userId: string) {
  const m = await ctx.prisma.duoMembership.findFirst({
    where: { userId, active: true, duo: { status: "ACTIVE" } },
    include: { duo: { include: { memberships: { where: { active: true }, include: { user: { include: { avatar: true, profile: true, privacy: true } } } } } } },
  });
  return m?.duo ?? null;
}

/** Server-side authorization: throws unless the user is an active member of an active duo. */
export async function requireDuo(ctx: AppContext, userId: string) {
  const duo = await getActiveDuo(ctx, userId);
  if (!duo) throw forbidden("Tu dois former un duo pour accéder à cette fonctionnalité.");
  return duo;
}

export function partnerOf(duo: { memberships: { userId: string }[] }, userId: string): string | null {
  return duo.memberships.find((m) => m.userId !== userId)?.userId ?? null;
}

export async function addLegacy(ctx: AppContext, duoId: string, kind: string, title: string, detail = "") {
  await ctx.prisma.legacyEntry.create({ data: { duoId, kind, title, detail } });
}

const updateDuoSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  emblem: z.string().trim().min(1).max(8).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export function duoRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get("/api/duo", async (req) => {
    const userId = requireUser(req);
    const duo = await getActiveDuo(ctx, userId);
    if (!duo) {
      const pending = await ctx.prisma.duoInvitation.findFirst({
        where: { inviterId: userId, status: "PENDING", expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      });
      return { duo: null, pendingInvitation: pending ? { code: pending.code, expiresAt: pending.expiresAt } : null };
    }
    const [wallet, inventory, achievements, legacy, finished] = await Promise.all([
      ctx.prisma.wallet.findUnique({ where: { duoId: duo.id } }),
      ctx.prisma.inventoryItem.findMany({ where: { duoId: duo.id } }),
      ctx.prisma.duoAchievement.findMany({ where: { duoId: duo.id }, orderBy: { unlockedAt: "desc" } }),
      ctx.prisma.legacyEntry.findMany({ where: { duoId: duo.id }, orderBy: { createdAt: "desc" }, take: 30 }),
      ctx.prisma.gameSession.findMany({
        where: { duoId: duo.id, status: "FINISHED", endedAt: { not: null } },
        select: { endedAt: true },
      }),
    ]);
    return {
      duo: {
        id: duo.id,
        name: duo.name,
        emblem: duo.emblem,
        color: duo.color,
        createdAt: duo.createdAt,
        xp: duo.xp,
        level: levelFromXp(duo.xp),
        coins: wallet?.coins ?? 0,
        inventory: Object.fromEntries(inventory.map((i) => [i.itemId, i.quantity])),
        members: duo.memberships.map((m) => ({
          userId: m.userId,
          displayName: m.user.displayName,
          bio: m.user.profile?.bio ?? "",
          avatar: m.user.avatar,
          level: levelFromXp(m.user.profile?.xp ?? 0),
          // Presence is only exposed if the member allows it.
          online: m.user.privacy?.showPresence === false ? null : ctx.presence.isOnline(m.userId),
          joinedAt: m.joinedAt,
        })),
        achievements: achievements.map((a) => ({ ...ACHIEVEMENTS.find((d) => d.id === a.achievementId), id: a.achievementId, unlockedAt: a.unlockedAt })),
        legacy,
        streak: computeDayStreak(
          finished.map((f) => f.endedAt!),
          new Date(),
        ),
      },
    };
  });

  app.patch("/api/duo", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const data = parse(updateDuoSchema, req.body);
    const updated = await ctx.prisma.duo.update({ where: { id: duo.id }, data });
    ctx.io.to(rooms.duo(duo.id)).emit(ServerEvents.duoUpdated, { reason: "identity" });
    return { duo: { id: updated.id, name: updated.name, emblem: updated.emblem, color: updated.color } };
  });

  // ── Invitations ──
  app.post("/api/duo/invitations", async (req) => {
    const userId = requireUser(req);
    if (await getActiveDuo(ctx, userId)) throw conflict("Tu fais déjà partie d'un duo.", "ALREADY_IN_DUO");
    await ctx.prisma.duoInvitation.updateMany({ where: { inviterId: userId, status: "PENDING" }, data: { status: "REVOKED" } });
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const inv = await ctx.prisma.duoInvitation.create({
          data: { code: invitationCode(), inviterId: userId, expiresAt: new Date(Date.now() + INVITATION_TTL_MS) },
        });
        return { code: inv.code, expiresAt: inv.expiresAt };
      } catch (e: any) {
        if (e?.code !== "P2002") throw e; // retry on code collision only
      }
    }
    throw new Error("Could not generate a unique invitation code");
  });

  app.delete("/api/duo/invitations", async (req) => {
    const userId = requireUser(req);
    await ctx.prisma.duoInvitation.updateMany({ where: { inviterId: userId, status: "PENDING" }, data: { status: "REVOKED" } });
    return { ok: true };
  });

  app.get<{ Params: { code: string } }>("/api/duo/invitations/:code", async (req) => {
    requireUser(req);
    const inv = await ctx.prisma.duoInvitation.findUnique({
      where: { code: req.params.code.toUpperCase() },
      include: { inviter: { include: { avatar: true } } },
    });
    if (!inv) throw notFound("Code d'invitation inconnu.");
    const valid = inv.status === "PENDING" && inv.expiresAt > new Date();
    return {
      code: inv.code,
      valid,
      status: valid ? "PENDING" : inv.status === "PENDING" ? "EXPIRED" : inv.status,
      inviter: { id: inv.inviterId, displayName: inv.inviter.displayName, avatar: inv.inviter.avatar },
      expiresAt: inv.expiresAt,
    };
  });

  /** Explicit consent of the invitee. The inviter consented by creating the invitation. */
  app.post<{ Params: { code: string } }>("/api/duo/invitations/:code/accept", async (req) => {
    const userId = requireUser(req);
    const code = req.params.code.toUpperCase();
    const duo = await ctx.prisma.$transaction(async (tx) => {
      const inv = await tx.duoInvitation.findUnique({ where: { code }, include: { inviter: true } });
      if (!inv || inv.status !== "PENDING" || inv.expiresAt < new Date()) throw badRequest("Cette invitation n'est plus valide.", "INVITATION_INVALID");
      if (inv.inviterId === userId) throw badRequest("Tu ne peux pas accepter ta propre invitation.", "OWN_INVITATION");
      const busy = await tx.duoMembership.findFirst({ where: { userId: { in: [userId, inv.inviterId] }, active: true } });
      if (busy) throw conflict(busy.userId === userId ? "Tu fais déjà partie d'un duo." : "Cette personne fait déjà partie d'un duo.", "ALREADY_IN_DUO");
      // Atomic claim: only one acceptance can flip PENDING -> ACCEPTED.
      const claimed = await tx.duoInvitation.updateMany({
        where: { id: inv.id, status: "PENDING" },
        data: { status: "ACCEPTED", acceptedById: userId, acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw conflict("Invitation déjà utilisée.", "INVITATION_INVALID");
      const me = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const created = await tx.duo.create({
        data: {
          name: `${inv.inviter.displayName} & ${me.displayName}`,
          memberships: { create: [{ userId: inv.inviterId }, { userId }] },
          wallet: { create: { coins: WELCOME_COINS } },
          world: { create: {} },
          legacy: { create: { kind: "duo", title: "Naissance du duo", detail: `${inv.inviter.displayName} et ${me.displayName} rejoignent le DUOVERSE.` } },
        },
      });
      await tx.currencyTransaction.create({
        data: { walletId: created.id, amount: WELCOME_COINS, reason: "Bienvenue dans le DUOVERSE", idempotencyKey: `welcome:${created.id}` },
      });
      await tx.duoInvitation.updateMany({ where: { inviterId: userId, status: "PENDING" }, data: { status: "REVOKED" } });
      return { duo: created, inviterId: inv.inviterId, myName: me.displayName };
    });
    ctx.io.in(rooms.user(duo.inviterId)).socketsJoin(rooms.duo(duo.duo.id));
    ctx.io.in(rooms.user(userId)).socketsJoin(rooms.duo(duo.duo.id));
    ctx.io.to(rooms.user(duo.inviterId)).emit(ServerEvents.duoUpdated, { reason: "created" });
    await ctx.notifier.notify(duo.inviterId, "duo", "Votre duo est formé !", `${duo.myName} a accepté ton invitation.`, "/");
    return { duoId: duo.duo.id };
  });

  /**
   * Dissociation. Either member can leave at any time (no consent of the partner needed).
   * The duo is DISSOLVED: open sessions are cancelled, the shared world/wallet are frozen
   * and stay attached to the dissolved duo (see PRODUCT_SPEC §3 — shared items policy).
   */
  app.post("/api/duo/leave", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const partnerId = partnerOf(duo, userId);
    await dissolveDuo(ctx, duo.id);
    if (partnerId) await ctx.notifier.notify(partnerId, "duo", "Duo dissous", "Ton duo a été dissous par ton ou ta partenaire. Tu peux inviter quelqu'un de nouveau.", "/");
    return { ok: true };
  });

  app.get("/api/duo/stats", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    return computeDuoStats(ctx, duo.id, duo.memberships.map((m) => m.userId));
  });
}

export async function dissolveDuo(ctx: AppContext, duoId: string) {
  await ctx.prisma.$transaction([
    ctx.prisma.duo.update({ where: { id: duoId }, data: { status: "DISSOLVED", dissolvedAt: new Date() } }),
    ctx.prisma.duoMembership.updateMany({ where: { duoId, active: true }, data: { active: false, leftAt: new Date() } }),
  ]);
  await ctx.sessions.cancelAllForDuo(duoId);
  ctx.io.to(rooms.duo(duoId)).emit(ServerEvents.duoUpdated, { reason: "dissolved" });
  ctx.io.in(rooms.duo(duoId)).socketsLeave(rooms.duo(duoId));
}

/**
 * Rivalry Meter + coop stats, computed from persisted results only.
 * This is a playful game statistic, never a measure of the relationship.
 */
export async function computeDuoStats(ctx: AppContext, duoId: string, memberIds: string[]) {
  const results = await ctx.prisma.gameResult.findMany({ where: { duoId }, orderBy: { createdAt: "asc" } });
  const wins: Record<string, number> = Object.fromEntries(memberIds.map((id) => [id, 0]));
  let draws = 0;
  let coopSuccess = 0;
  let coopTotal = 0;
  let revenges = 0;
  const lastWinnerByGame = new Map<string, string | null>();
  const perGame: Record<string, { played: number; coopSuccess: number; wins: Record<string, number>; best: number }> = {};
  let streak: { userId: string | null; count: number } = { userId: null, count: 0 };

  for (const r of results) {
    const o = r.outcome as any;
    const g = (perGame[r.gameId] ??= { played: 0, coopSuccess: 0, wins: {}, best: 0 });
    g.played++;
    const bestScore = Math.max(0, ...Object.values((o?.scores ?? {}) as Record<string, number>));
    g.best = Math.max(g.best, bestScore);
    if (o?.relation === "coop") {
      coopTotal++;
      if (r.success) {
        coopSuccess++;
        g.coopSuccess++;
      }
      continue;
    }
    if (r.winnerId === null) {
      draws++;
    } else {
      if (r.winnerId in wins) wins[r.winnerId]++;
      g.wins[r.winnerId] = (g.wins[r.winnerId] ?? 0) + 1;
      const prev = lastWinnerByGame.get(r.gameId);
      if (prev && prev !== r.winnerId) revenges++;
      streak = streak.userId === r.winnerId ? { userId: r.winnerId, count: streak.count + 1 } : { userId: r.winnerId, count: 1 };
    }
    lastWinnerByGame.set(r.gameId, r.winnerId);
  }

  return {
    totalGames: results.length,
    rivalry: { wins, draws, revenges, currentStreak: streak },
    coop: { total: coopTotal, success: coopSuccess },
    perGame,
  };
}
