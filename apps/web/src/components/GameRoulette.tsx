"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { listManifests, MOODS } from "@duoverse/engine";
import { Chip } from "./ui";

const TIMES = [5, 15, 30, 60] as const;
const manifests = listManifests();

/** "Nous avons 5 minutes / envie de rire…" -> deterministic suggestions from the server. */
export function GameRoulette() {
  const [minutes, setMinutes] = useState<number>(15);
  const [mood, setMood] = useState<keyof typeof MOODS>("laugh");
  const { data } = useSWR<{ recommendations: { gameId: string; score: number; reasons: string[] }[] }>(`/api/games/roulette?minutes=${minutes}&mood=${mood}`);
  const top = data?.recommendations.slice(0, 2) ?? [];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-2 text-sm text-muted">Nous avons…</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Temps disponible">
          {TIMES.map((t) => (
            <button key={t} role="radio" aria-checked={minutes === t} onClick={() => setMinutes(t)} className={clsx("rounded-full border px-3.5 py-1.5 text-sm", minutes === t ? "border-tide bg-tide/10 text-ink" : "border-line text-muted")}>
              {t === 60 ? "1 h et plus" : `${t} min`}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm text-muted">Et nous voulons…</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Humeur">
          {(Object.keys(MOODS) as (keyof typeof MOODS)[]).map((m) => (
            <button key={m} role="radio" aria-checked={mood === m} onClick={() => setMood(m)} className={clsx("rounded-full border px-3.5 py-1.5 text-sm", mood === m ? "border-tide bg-tide/10 text-ink" : "border-line text-muted")}>
              {MOODS[m].replace(/^Nous (avons envie de |voulons )/, "")}
            </button>
          ))}
        </div>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {top.map((r, i) => {
          const m = manifests.find((g) => g.id === r.gameId)!;
          return (
            <li key={r.gameId}>
              <Link href={`/play/${m.id}`} className="flex h-full flex-col gap-1 rounded-2xl border border-line bg-abyss-2 p-4 hover:border-muted" style={{ borderTopColor: m.accent, borderTopWidth: 3 }}>
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{m.name}</span>
                  {i === 0 && <Chip tone="tide">Notre suggestion</Chip>}
                </span>
                <span className="text-sm text-muted">{m.tagline}</span>
                <span className="mt-1 text-xs text-faint">{r.reasons.join(" • ") || `${m.durationMinutes[0]}–${m.durationMinutes[1]} min`}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
