/**
 * Duo trophies. Evaluated server-side after each finished game, from persisted
 * statistics only (never from client claims). Unlocks are idempotent
 * (unique constraint duoId+achievementId).
 */
export interface DuoStatsSnapshot {
  gamesPlayed: number;
  coopWins: number;
  versusGames: number;
  /** Number of distinct games finished at least once. */
  distinctGames: number;
  /** Max consecutive coop successes. */
  coopStreak: number;
  /** Times a player won right after losing to the partner (same game). */
  revenges: number;
  /** Detective cases solved. */
  casesSolved: number;
  /** Blind & Guide successes with zero lives lost. */
  perfectGuides: number;
  /** Hidden Orders wins. */
  strategyWins: number;
  /** Buildings placed in the world. */
  buildings: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  glyph: string;
  check: (s: DuoStatsSnapshot) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-game", name: "Premier pas", description: "Terminer votre première partie ensemble.", glyph: "🎮", check: (s) => s.gamesPlayed >= 1 },
  { id: "telepathic-duo", name: "Duo télépathique", description: "Réussir 3 parties coopératives d'affilée.", glyph: "🧠", check: (s) => s.coopStreak >= 3 },
  { id: "chaos-kings", name: "Rois du chaos", description: "Disputer 10 duels compétitifs.", glyph: "🌀", check: (s) => s.versusGames >= 10 },
  { id: "time-masters", name: "Maîtres du temps", description: "Réussir Blind & Guide sans perdre une vie.", glyph: "⏱️", check: (s) => s.perfectGuides >= 1 },
  { id: "strategy-geniuses", name: "Génies de la stratégie", description: "Remporter 5 parties de Hidden Orders.", glyph: "♟️", check: (s) => s.strategyWins >= 5 },
  { id: "impossible-architects", name: "Architectes de l'impossible", description: "Construire 5 bâtiments sur votre île.", glyph: "🏗️", check: (s) => s.buildings >= 5 },
  { id: "revenge-experts", name: "Experts de la revanche", description: "Prendre 3 revanches victorieuses.", glyph: "🔁", check: (s) => s.revenges >= 3 },
  { id: "legendary-detectives", name: "Détectives légendaires", description: "Résoudre une enquête de Detective Agency.", glyph: "🕵️", check: (s) => s.casesSolved >= 1 },
  { id: "invincible-duo", name: "Duo invincible", description: "Terminer au moins une partie de chacun des jeux disponibles.", glyph: "💎", check: (s) => s.distinctGames >= 4 },
];

export function evaluateAchievements(stats: DuoStatsSnapshot, alreadyUnlocked: Set<string>): string[] {
  return ACHIEVEMENTS.filter((a) => !alreadyUnlocked.has(a.id) && a.check(stats)).map((a) => a.id);
}
