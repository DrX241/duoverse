import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { ACHIEVEMENTS, listGames, listManifests, recommendGames, MOODS, type Outcome } from "@duoverse/engine";
import type { AppContext } from "../context";
import { parse } from "../lib/validate";
import { requireUser } from "../modules/auth";
import { getActiveDuo, partnerOf, requireDuo } from "../modules/duo";

/** Upserts the engine catalog into the DB (Game table) at startup. */
export async function syncCatalog(ctx: AppContext) {
  for (const g of listGames()) {
    const m = g.manifest;
    await ctx.prisma.game.upsert({
      where: { id: m.id },
      create: { id: m.id, version: m.version, manifest: m as unknown as Prisma.InputJsonValue },
      update: { version: m.version, manifest: m as unknown as Prisma.InputJsonValue },
    });
  }
  for (const a of ACHIEVEMENTS) {
    await ctx.prisma.achievement.upsert({
      where: { id: a.id },
      create: { id: a.id, name: a.name, description: a.description, glyph: a.glyph },
      update: { name: a.name, description: a.description, glyph: a.glyph },
    });
  }
}

const createSchema = z.object({
  gameId: z.string(),
  mode: z.string(),
  config: z.record(z.unknown()).optional(),
  rematchOf: z.string().optional(),
});

export function gameRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Catalog with per-duo progression (plays, best score). */
  app.get("/api/games", async (req) => {
    const userId = requireUser(req);
    const duo = await getActiveDuo(ctx, userId);
    const progress: Record<string, { played: number; best: number; wins: number }> = {};
    if (duo) {
      const results = await ctx.prisma.gameResult.findMany({ where: { duoId: duo.id } });
      for (const r of results) {
        const o = r.outcome as unknown as Outcome;
        const p = (progress[r.gameId] ??= { played: 0, best: 0, wins: 0 });
        p.played++;
        p.best = Math.max(p.best, o.scores?.[userId] ?? 0);
        if (r.winnerId === userId || r.success) p.wins++;
      }
    }
    return { games: listManifests().map((m) => ({ ...m, progress: progress[m.id] ?? { played: 0, best: 0, wins: 0 } })) };
  });

  /** roulette des jeux. */
  app.get<{ Querystring: { minutes?: string; mood?: string } }>("/api/games/roulette", async (req) => {
    const userId = requireUser(req);
    const duo = await getActiveDuo(ctx, userId);
    const partnerId = duo ? partnerOf(duo, userId) : null;
    const minutes = [5, 15, 30, 60].includes(Number(req.query.minutes)) ? (Number(req.query.minutes) as 5) : 15;
    const mood = (Object.keys(MOODS).includes(req.query.mood ?? "") ? req.query.mood : "laugh") as keyof typeof MOODS;
    return {
      recommendations: recommendGames(listManifests(), {
        minutes,
        mood,
        partnerOnline: partnerId ? ctx.presence.isOnline(partnerId) : false,
      }),
    };
  });

  app.post("/api/sessions", async (req) => {
    const userId = requireUser(req);
    const input = parse(createSchema, req.body);
    return ctx.sessions.createLobby(userId, input);
  });

  app.post<{ Params: { id: string } }>("/api/sessions/:id/cancel", async (req) => {
    const userId = requireUser(req);
    await ctx.sessions.cancel(userId, req.params.id);
    return { ok: true };
  });

  /** Open sessions of my duo (lobbies, active, paused): "Parties en cours" & invitations. */
  app.get("/api/sessions", async (req) => {
    const userId = requireUser(req);
    const duo = await getActiveDuo(ctx, userId);
    if (!duo) return { sessions: [] };
    const sessions = await ctx.prisma.gameSession.findMany({
      where: { duoId: duo.id, status: { in: ["LOBBY", "ACTIVE", "PAUSED"] } },
      include: { participants: true },
      orderBy: { lastActivityAt: "desc" },
      take: 20,
    });
    return {
      sessions: sessions.map((s) => {
        const me = s.participants.find((p) => p.userId === userId);
        return {
          id: s.id,
          gameId: s.gameId,
          mode: s.mode,
          status: s.status.toLowerCase(),
          hostId: s.hostId,
          createdAt: s.createdAt,
          lastActivityAt: s.lastActivityAt,
          myReady: me?.ready ?? false,
          invitedByPartner: s.status === "LOBBY" && s.hostId !== userId,
        };
      }),
    };
  });

  app.get<{ Querystring: { gameId?: string } }>("/api/sessions/history", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const results = await ctx.prisma.gameResult.findMany({
      where: { duoId: duo.id, ...(req.query.gameId ? { gameId: req.query.gameId } : {}) },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return {
      history: results.map((r) => ({
        sessionId: r.sessionId,
        gameId: r.gameId,
        createdAt: r.createdAt,
        winnerId: r.winnerId,
        success: r.success,
        outcome: r.outcome,
      })),
    };
  });
}
