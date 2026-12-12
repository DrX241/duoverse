"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { listManifests, MOODS } from "@duoverse/engine";
import { COVERS } from "@/games/meta";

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
            <button key={t} role="radio" aria-checked={minutes === t} onClick={() => setMinutes(t)} className={clsx("press rounded-full px-4 py-2 text-sm font-bold", minutes === t ? "bg-ink text-white" : "bg-abyss-2 text-ink")}>
              {t === 60 ? "1 h et plus" : `${t} min`}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm text-muted">Et nous voulons…</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Humeur">
          {(Object.keys(MOODS) as (keyof typeof MOODS)[]).map((m) => (
            <button key={m} role="radio" aria-checked={mood === m} onClick={() => setMood(m)} className={clsx("press rounded-full px-4 py-2 text-sm font-bold", mood === m ? "bg-ink text-white" : "bg-abyss-2 text-ink")}>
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
              <Link href={`/play/${m.id}`} className="press flex h-full flex-col gap-1 rounded-2xl p-4" style={{ background: COVERS[m.id]?.bg === "#ffffff" ? "var(--color-abyss)" : COVERS[m.id]?.bg, color: COVERS[m.id]?.fg }}>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-base font-extrabold">{m.name}</span>
                  {i === 0 && <span className="text-xs font-bold opacity-90">Suggestion</span>}
                </span>
                <span className="text-sm opacity-90">{m.tagline}</span>
                <span className="mt-1 text-xs opacity-90">{r.reasons.map((x, j) => (j === 0 ? x : x.charAt(0).toLowerCase() + x.slice(1))).join(", ") || `${m.durationMinutes[0]} à ${m.durationMinutes[1]} min`}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
