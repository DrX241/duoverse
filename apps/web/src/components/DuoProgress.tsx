"use client";
import { MATERIALS, type MaterialId } from "@duoverse/engine";
import type { DuoDTO } from "@/lib/hooks";
import { Progress } from "./ui";

export function DuoProgress({ duo }: { duo: DuoDTO }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="font-display text-sm font-semibold">Niveau {duo.level.level}</span>
          <span className="text-xs text-muted">
            {duo.level.into} / {duo.level.needed} XP
          </span>
        </div>
        <Progress value={duo.level.into} max={duo.level.needed} label="Progression du duo" color="linear-gradient(90deg,var(--color-ion),var(--color-tide),var(--color-ember))" />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <span>
          <span className="font-display font-semibold text-gold">{duo.coins}</span> <span className="text-muted">DuoCoins</span>
        </span>
        {(Object.keys(MATERIALS) as MaterialId[]).map((m) => (
          <span key={m} title={`${MATERIALS[m].name} (${MATERIALS[m].source})`}>
            <span aria-hidden>{MATERIALS[m].glyph}</span> <span className="font-semibold">{duo.inventory[m] ?? 0}</span>{" "}
            <span className="sr-only">{MATERIALS[m].name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
