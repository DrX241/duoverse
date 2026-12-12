import clsx from "clsx";
import type { GameManifest } from "@duoverse/engine";
import { COVERS } from "@/games/meta";

/** Flat cover: the game's colour, its name and its pictogram. */
export function GameArt({ game, tall }: { game: GameManifest; tall?: boolean }) {
  const c = COVERS[game.id] ?? { bg: "#15151c", fg: "#ffffff", icon: "" };
  return (
    <div className={clsx("flex items-center justify-between gap-3 px-5", tall ? "h-44" : "h-28")} style={{ background: c.bg, color: c.fg }} aria-hidden>
      <span className={clsx("font-display leading-[1.05]", tall ? "text-3xl" : "text-2xl")}>{game.name}</span>
      <svg width={tall ? 80 : 60} height={tall ? 80 : 60} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
        <path d={c.icon} />
      </svg>
    </div>
  );
}
