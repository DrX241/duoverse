import type { GameManifest, MaterialId, Outcome, PlayerId } from "./types";

export interface PlayerReward {
  playerId: PlayerId;
  xp: number;
}

export interface RewardBundle {
  players: PlayerReward[];
  duoXp: number;
  duoCoins: number;
  material: { id: MaterialId; amount: number };
}

/**
 * Deterministic reward table. Pure function of the outcome: the server applies it
 * inside a single DB transaction with an idempotency key (one reward per session).
 *
 * Design rules:
 * - Coop success rewards the duo generously; coop defeat still rewards effort.
 * - Versus: both players earn; the winner earns more XP, but duo coins are shared
 *   so competition never hurts the common space.
 * - Forfeit: the player who abandoned earns nothing, and the duo gets the minimum.
 */
export function computeRewards(manifest: GameManifest, outcome: Outcome): RewardBundle {
  const ids = Object.keys(outcome.scores);
  const durationFactor = Math.max(1, Math.round((manifest.durationMinutes[0] + manifest.durationMinutes[1]) / 2 / 5));

  if (outcome.forfeitedBy) {
    return {
      players: ids.map((id) => ({ playerId: id, xp: id === outcome.forfeitedBy ? 0 : 10 })),
      duoXp: 5,
      duoCoins: 5,
      material: { id: manifest.material, amount: 0 },
    };
  }

  if (outcome.relation === "coop") {
    const success = !!outcome.success;
    return {
      players: ids.map((id) => ({ playerId: id, xp: (success ? 40 : 20) * durationFactor })),
      duoXp: (success ? 60 : 25) * durationFactor,
      duoCoins: (success ? 50 : 20) * durationFactor,
      material: { id: manifest.material, amount: success ? 2 : 1 },
    };
  }

  return {
    players: ids.map((id) => ({
      playerId: id,
      xp: (outcome.winnerId === id ? 40 : outcome.winnerId === null ? 30 : 20) * durationFactor,
    })),
    duoXp: 35 * durationFactor,
    duoCoins: 30 * durationFactor,
    material: { id: manifest.material, amount: 1 },
  };
}

/** XP needed to go from level n to n+1. */
export function xpForLevel(level: number): number {
  return 100 + (level - 1) * 50;
}

/** Level & progress for a total amount of XP. */
export function levelFromXp(totalXp: number): { level: number; into: number; needed: number } {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalXp));
  while (remaining >= xpForLevel(level)) {
    remaining -= xpForLevel(level);
    level++;
  }
  return { level, into: remaining, needed: xpForLevel(level) };
}
