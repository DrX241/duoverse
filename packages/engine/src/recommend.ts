import type { GameManifest } from "./sdk/types";

/**
 * roulette des jeux (PRODUCT_SPEC §10): deterministic, explainable recommendation
 * from the time the duo has and their mood. No AI required.
 */
export type Mood = "laugh" | "compete" | "think" | "adventure" | "chill";
export type TimeBudget = 5 | 15 | 30 | 60;

export const MOODS: Record<Mood, string> = {
  laugh: "Nous avons envie de rire",
  compete: "Nous voulons nous affronter",
  think: "Nous voulons réfléchir",
  adventure: "Nous voulons vivre une aventure",
  chill: "Nous voulons jouer tranquillement",
};

export interface Recommendation {
  gameId: string;
  score: number;
  reasons: string[];
}

export function recommendGames(
  manifests: GameManifest[],
  input: { minutes: TimeBudget; mood: Mood; partnerOnline: boolean },
): Recommendation[] {
  return manifests
    .map((m) => {
      let score = 0;
      const reasons: string[] = [];
      if (m.durationMinutes[0] <= input.minutes) {
        score += 3;
        if (m.durationMinutes[1] <= input.minutes) reasons.push(`Tient en ${input.minutes} min`);
      } else {
        score -= 5;
      }
      const c = m.categories;
      const moodMatch: Record<Mood, boolean> = {
        laugh: c.includes("arcade") || (m.relation === "coop" && m.timing === "realtime"),
        compete: m.relation === "versus",
        think: c.includes("reflection") || c.includes("strategy"),
        adventure: c.includes("adventure"),
        chill: m.timing === "turn-based" || m.difficulty === 1,
      };
      if (moodMatch[input.mood]) {
        score += 4;
        reasons.push(MOODS[input.mood]);
      }
      if (m.timing === "realtime" && !input.partnerOnline) {
        score -= 3;
        reasons.push("Nécessite que votre partenaire soit connecté·e");
      }
      if (m.timing === "turn-based" && !input.partnerOnline) {
        score += 2;
        reasons.push("Jouable à des moments différents");
      }
      return { gameId: m.id, score, reasons };
    })
    .sort((a, b) => b.score - a.score);
}
