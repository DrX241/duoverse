import clsx from "clsx";
import type { GameManifest } from "@duoverse/engine";

/** Generated cover: a pattern specific to each game, in its accent color. */
export function GameArt({ game, tall }: { game: GameManifest; tall?: boolean }) {
  const pattern: Record<string, string> = {
    "blind-and-guide": `radial-gradient(circle at 30% 60%, ${game.accent}66 0 18%, transparent 19%), repeating-linear-gradient(90deg, #ffffff10 0 2px, transparent 2px 24px), repeating-linear-gradient(0deg, #ffffff10 0 2px, transparent 2px 24px)`,
    "hidden-orders": `repeating-conic-gradient(${game.accent}33 0 25%, transparent 0 50%) 0 0/40px 40px`,
    "color-clash": `linear-gradient(135deg, #8b6cff88 0 50%, #ff7a5c88 50% 100%)`,
    "detective-agency": `repeating-linear-gradient(-8deg, ${game.accent}22 0 14px, transparent 14px 30px)`,
  };
  return (
    <div className={clsx("relative grid place-items-center", tall ? "h-44" : "h-28")} style={{ background: `${pattern[game.id] ?? ""}, var(--color-abyss-2)` }} aria-hidden>
      <span className="font-display text-2xl font-bold opacity-90 drop-shadow" style={{ color: "white" }}>
        {game.name}
      </span>
    </div>
  );
}
