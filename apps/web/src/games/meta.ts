/** Display metadata for games and universes. Plain module: safe in server and client components. */
export const UNIVERSES: Record<string, { name: string; tagline: string; color: string }> = {
  paradox: { name: "Paradoxe", tagline: "Vous ne voyez pas le même monde.", color: "#2f4bff" },
  "love-wars": { name: "Guerre des cœurs", tagline: "Stratégie, l'un contre l'autre.", color: "#15151c" },
  "duo-arena": { name: "L'Arène", tagline: "Parties de quelques minutes, l'un contre l'autre.", color: "#ff6b2c" },
  "secret-life": { name: "Vie secrète", tagline: "Enquêtes sur plusieurs jours, ensemble.", color: "#0e8a43" },
};

/** Flat cover of each game: background, text colour and a geometric pictogram (64×64, stroked). */
export const COVERS: Record<string, { bg: string; fg: string; icon: string }> = {
  "blind-and-guide": { bg: "#2f4bff", fg: "#ffffff", icon: "M6 32s9-14 26-14 26 14 26 14-9 14-26 14S6 32 6 32zM32 38a6 6 0 1 0 0-12 6 6 0 0 0 0 12z" },
  "hidden-orders": { bg: "#15151c", fg: "#ffffff", icon: "M14 18h26v34H14zM24 12h26v34" },
  "color-clash": { bg: "#ff6b2c", fg: "#15151c", icon: "M8 8h20v20H8zM36 8h20v20H36zM8 36h20v20H8zM36 36h20v20H36z" },
  "detective-agency": { bg: "#ffffff", fg: "#15151c", icon: "M28 44a16 16 0 1 0 0-32 16 16 0 0 0 0 32zM40 40l14 14" },
};

export const CATEGORY_LABELS: Record<string, string> = {
  coop: "Coopération",
  competition: "Compétition",
  strategy: "Stratégie",
  arcade: "Arcade",
  adventure: "Aventure",
  reflection: "Réflexion",
  quick: "Jeu rapide",
  async: "Asynchrone",
};

export const MODE_LABELS: Record<string, string> = {
  "duo-realtime": "En direct",
  "duo-async": "À votre rythme",
  local: "Même appareil",
  "solo-training": "Entraînement solo",
  "2v2": "2 contre 2",
};

/** "En direct, à votre rythme" — modes as one phrase, capital on the first word only. */
export function modesText(modes: string[]): string {
  const s = modes.map((x) => (MODE_LABELS[x] ?? x).toLowerCase()).join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
