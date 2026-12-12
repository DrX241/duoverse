export function timeAgo(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `il y a ${Math.floor(s / 86400)} j`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export const SEAT_COLORS = ["#2f4bff", "#ff6b2c"] as const;
/** Seat A is a disc, seat B a rounded square, everywhere in the app. */
export const SEAT_SHAPES = ["rounded-full", "rounded-[30%]"] as const;

export function clockText(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
