"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import type { GameManifest } from "@duoverse/engine";
import { COVERS } from "@/games/meta";
import { ErrorBox, Loading, NotYet } from "@/components/ui";
import { GameRoulette } from "@/components/GameRoulette";

type CatalogGame = GameManifest & { progress: { played: number; best: number; wins: number } };
const FILTERS = [
  { id: null, label: "Tous" },
  { id: "coop", label: "Ensemble" },
  { id: "versus", label: "L'un contre l'autre" },
] as const;
const PLANNED = ["Briseurs de temps", "Protocole d'évasion", "Deux royaumes", "Territoire", "Cuisine folle", "Dessine et devine", "Infiltré", "Boîte mystère"];

export default function Catalog() {
  const { data, error, isLoading, mutate } = useSWR<{ games: CatalogGame[] }>("/api/games");
  const [filter, setFilter] = useState<string | null>(null);
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox message={error.message} onRetry={() => mutate()} />;
  const games = (data?.games ?? []).filter((g) => !filter || (filter === "coop" ? g.relation === "coop" : g.relation !== "coop"));

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <h1 className="font-display px-1 pt-2 text-[2.5rem] leading-none">Jeux</h1>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filtres">
        {FILTERS.map((f) => (
          <button
            key={f.label}
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={clsx("press h-10 shrink-0 rounded-full px-4 text-sm font-bold", filter === f.id ? "bg-ink text-white" : "bg-panel text-ink")}
          >
            {f.label}
          </button>
        ))}
      </div>
      <ul className="flex flex-col gap-3">
        {games.map((g) => {
          const c = COVERS[g.id] ?? { bg: "#15151c", fg: "#ffffff", icon: "" };
          return (
            <li key={g.id}>
              <Link href={`/play/${g.id}`} className="press flex min-h-[7.5rem] items-center justify-between gap-3 rounded-[var(--radius-panel)] px-5 py-5" style={{ background: c.bg, color: c.fg }}>
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="font-display text-[1.45rem] leading-[1.05]">{g.name}</span>
                  <span className="text-sm leading-snug opacity-90">
                    {g.relation === "coop" ? "Ensemble" : "Face à face"}, {g.timing === "realtime" ? "en direct" : "à votre rythme"}, {g.durationMinutes[0]} à {g.durationMinutes[1]} min
                  </span>
                  {g.progress.played > 0 && (
                    <span className="text-sm leading-snug opacity-90">
                      {g.progress.played} partie{g.progress.played > 1 ? "s" : ""} jouée{g.progress.played > 1 ? "s" : ""}
                    </span>
                  )}
                </span>
                <svg width="60" height="60" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
                  <path d={c.icon} />
                </svg>
              </Link>
            </li>
          );
        })}
      </ul>

      <section className="rounded-[var(--radius-panel)] bg-panel p-5">
        <h2 className="mb-3 text-lg font-extrabold">Pas d'idée ?</h2>
        <GameRoulette />
      </section>

      <section className="rounded-[var(--radius-panel)] bg-panel p-5">
        <h2 className="text-lg font-extrabold">Prochains jeux</h2>
        <p className="mt-1 text-sm text-muted">Ils sont prévus, pas encore jouables.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PLANNED.map((n) => (
            <NotYet key={n}>{n}</NotYet>
          ))}
        </div>
      </section>
    </div>
  );
}
