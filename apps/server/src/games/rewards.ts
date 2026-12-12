import type { Prisma } from "@prisma/client";
import {
  ACHIEVEMENTS,
  computeRewards,
  evaluateAchievements,
  getCatalogItem,
  MATERIALS,
  ServerEvents,
  type AnyGameDefinition,
  type DuoStatsSnapshot,
  type Outcome,
  type RewardBundle,
} from "@duoverse/engine";
import { rooms, type AppContext } from "../context";

export interface GrantResult extends RewardBundle {
  unlockedAchievements: string[];
}

/**
 * Applies the result of a finished session exactly once.
 * The RewardGrant row (unique idempotencyKey = "session:<id>") is created in the same
 * transaction as every balance change: a retry, a crash/replay or a concurrent finish
 * cannot double-grant — the second transaction fails on the unique key and we return
 * the stored grant instead.
 */
export async function grantSessionRewards(
  ctx: AppContext,
  input: { sessionId: string; duoId: string; def: AnyGameDefinition; outcome: Outcome; members: { userId: string; displayName: string }[] },
): Promise<GrantResult> {
  const { sessionId, duoId, def, outcome } = input;
  const key = `session:${sessionId}`;
  const bundle = computeRewards(def.manifest, outcome);
  const result: GrantResult = { ...bundle, unlockedAchievements: [] };

  try {
    await ctx.prisma.$transaction(async (tx) => {
      await tx.rewardGrant.create({ data: { idempotencyKey: key, duoId, sessionId, payload: result as unknown as Prisma.InputJsonValue } });
      await tx.gameResult.create({
        data: {
          sessionId,
          gameId: def.manifest.id,
          duoId,
          outcome: outcome as unknown as Prisma.InputJsonValue,
          winnerId: outcome.relation === "versus" ? (outcome.winnerId ?? null) : null,
          success: outcome.relation === "coop" ? !!outcome.success : null,
        },
      });
      for (const p of bundle.players) {
        if (p.xp > 0) await tx.userProfile.updateMany({ where: { userId: p.playerId }, data: { xp: { increment: p.xp } } });
      }
      await tx.duo.update({ where: { id: duoId }, data: { xp: { increment: bundle.duoXp } } });
      if (bundle.duoCoins > 0) {
        await tx.wallet.update({ where: { duoId }, data: { coins: { increment: bundle.duoCoins } } });
        await tx.currencyTransaction.create({
          data: { walletId: duoId, amount: bundle.duoCoins, reason: `Partie de ${def.manifest.name}`, idempotencyKey: `${key}:coins` },
        });
      }
      if (bundle.material.amount > 0) {
        await tx.inventoryItem.upsert({
          where: { duoId_itemId: { duoId, itemId: bundle.material.id } },
          create: { duoId, itemId: bundle.material.id, quantity: bundle.material.amount },
          update: { quantity: { increment: bundle.material.amount } },
        });
      }
      await tx.gameSession.update({ where: { id: sessionId }, data: { status: "FINISHED", endedAt: new Date() } });
      await tx.legacyEntry.create({ data: { duoId, kind: "game", title: legacyTitle(def, outcome, input.members), detail: outcome.reason } });
    });
  } catch (e: any) {
    if (e?.code === "P2002") {
      const existing = await ctx.prisma.rewardGrant.findUnique({ where: { idempotencyKey: key } });
      if (existing) return existing.payload as unknown as GrantResult;
    }
    throw e;
  }

  result.unlockedAchievements = await unlockAchievements(ctx, duoId);
  if (result.unlockedAchievements.length) {
    await ctx.prisma.rewardGrant.update({ where: { idempotencyKey: key }, data: { payload: result as unknown as Prisma.InputJsonValue } });
  }
  ctx.io.to(rooms.duo(duoId)).emit(ServerEvents.duoUpdated, { reason: "rewards" });
  ctx.log.info({ sessionId, duoId, coins: bundle.duoCoins, material: MATERIALS[bundle.material.id].name }, "rewards granted");
  return result;
}

function legacyTitle(def: AnyGameDefinition, o: Outcome, members: { userId: string; displayName: string }[]) {
  const name = def.manifest.name;
  if (o.forfeitedBy) return `${name} : partie abandonnée`;
  if (o.relation === "coop") return o.success ? `${name} : mission réussie ensemble` : `${name} : mission échouée, à retenter !`;
  if (o.winnerId === null) return `${name} : égalité parfaite`;
  const winner = members.find((m) => m.userId === o.winnerId)?.displayName ?? "?";
  return `${name} : victoire de ${winner}`;
}

export async function duoStatsSnapshot(ctx: AppContext, duoId: string): Promise<DuoStatsSnapshot> {
  const [results, placements] = await Promise.all([
    ctx.prisma.gameResult.findMany({ where: { duoId }, orderBy: { createdAt: "asc" } }),
    ctx.prisma.worldPlacement.findMany({ where: { duoId } }),
  ]);
  let coopWins = 0,
    versusGames = 0,
    coopStreak = 0,
    bestStreak = 0,
    revenges = 0,
    casesSolved = 0,
    perfectGuides = 0,
    strategyWins = 0;
  const lastWinner = new Map<string, string | null>();
  for (const r of results) {
    const o = r.outcome as unknown as Outcome;
    if (o.forfeitedBy) continue;
    if (o.relation === "coop") {
      if (r.success) {
        coopWins++;
        coopStreak++;
        bestStreak = Math.max(bestStreak, coopStreak);
        if (r.gameId === "detective-agency") casesSolved++;
        if (r.gameId === "blind-and-guide" && (o.stats?.livesLost ?? 1) === 0) perfectGuides++;
      } else coopStreak = 0;
    } else {
      versusGames++;
      if (r.gameId === "hidden-orders" && r.winnerId) strategyWins++;
      const prev = lastWinner.get(r.gameId);
      if (prev && r.winnerId && prev !== r.winnerId) revenges++;
      lastWinner.set(r.gameId, r.winnerId);
    }
  }
  return {
    gamesPlayed: results.length,
    coopWins,
    versusGames,
    distinctGames: new Set(results.map((r) => r.gameId)).size,
    coopStreak: bestStreak,
    revenges,
    casesSolved,
    perfectGuides,
    strategyWins,
    buildings: placements.filter((p) => getCatalogItem(p.itemId)?.kind === "building").length,
  };
}

/** Idempotent: the (duoId, achievementId) unique constraint prevents double unlocks. */
export async function unlockAchievements(ctx: AppContext, duoId: string): Promise<string[]> {
  const stats = await duoStatsSnapshot(ctx, duoId);
  const already = new Set((await ctx.prisma.duoAchievement.findMany({ where: { duoId } })).map((a) => a.achievementId));
  const fresh = evaluateAchievements(stats, already);
  const unlocked: string[] = [];
  for (const id of fresh) {
    const r = await ctx.prisma.duoAchievement.createMany({ data: [{ duoId, achievementId: id }], skipDuplicates: true });
    if (r.count === 1) {
      unlocked.push(id);
      const def = ACHIEVEMENTS.find((a) => a.id === id)!;
      await ctx.prisma.legacyEntry.create({ data: { duoId, kind: "achievement", title: `Trophée débloqué : ${def.name}`, detail: def.description } });
      const members = await ctx.prisma.duoMembership.findMany({ where: { duoId, active: true } });
      for (const m of members) await ctx.notifier.notify(m.userId, "achievement", `Trophée : ${def.name}`, def.description, "/duo");
    }
  }
  return unlocked;
}
