/**
 * Minimal i18n layer. French is the reference language; English is scaffolded.
 * Usage: t("nav.home"). Missing keys fall back to French, then to the key itself.
 * Game texts come from the engine manifests (French for now) — see ROADMAP for full extraction.
 */
const fr = {
  "nav.home": "Accueil",
  "nav.play": "Jouer",
  "nav.world": "Notre monde",
  "nav.compete": "Compétitions",
  "nav.duo": "Notre duo",
  "common.loading": "Chargement…",
  "common.retry": "Réessayer",
  "common.cancel": "Annuler",
  "common.save": "Enregistrer",
  "common.soon": "Bientôt",
  "presence.online": "En ligne",
  "presence.offline": "Hors ligne",
  "presence.hidden": "Présence masquée",
  "conn.online": "Connecté",
  "conn.offline": "Reconnexion…",
} as const;

type Key = keyof typeof fr;
const en: Partial<Record<Key, string>> = {
  "nav.home": "Home",
  "nav.play": "Play",
  "nav.world": "Our world",
  "nav.compete": "Compete",
  "nav.duo": "Our duo",
  "common.loading": "Loading…",
  "common.retry": "Retry",
  "common.cancel": "Cancel",
  "common.save": "Save",
  "common.soon": "Soon",
};
const dicts = { fr, en } as const;
let locale: keyof typeof dicts = "fr";

export function setLocale(l: string) {
  if (l in dicts) locale = l as keyof typeof dicts;
}
export function t(key: Key): string {
  return (dicts[locale] as Partial<Record<Key, string>>)[key] ?? fr[key] ?? key;
}
