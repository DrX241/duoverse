"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import type { GameManifest } from "@duoverse/engine";
import { CATEGORY_LABELS, UNIVERSES } from "@/games/registry";
import { Chip, ErrorBox, Loading, NotYet } from "@/components/ui";
import { GameArt } from "@/components/GameArt";

type CatalogGame = GameManifest & { progress: { played: number; best: number; wins: number } };
const FILTERS = Object.keys(CATEGORY_LABELS);

export default function Catalog() {
  const { data, error, isLoading, mutate } = useSWR<{ games: CatalogGame[] }>("/api/games");
  const [filter, setFilter] = useState<string | null>(null);
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox message={error.message} onRetry={() => mutate()} />;
  const games = (data?.games ?? []).filter((g) => !filter || g.categories.includes(filter as never));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Jouer</h1>
        <p className="mt-1 text-muted">Quatre jeux disponibles aujourd'hui, un par univers. D'autres arrivent.</p>
      </div>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filtres">
        <button onClick={() => setFilter(null)} aria-pressed={!filter} className={clsx("shrink-0 rounded-full border px-3.5 py-1.5 text-sm", !filter ? "border-tide bg-tide/10" : "border-line text-muted")}>
          Tous
        </button>
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f === filter ? null : f)} aria-pressed={filter === f} className={clsx("shrink-0 rounded-full border px-3.5 py-1.5 text-sm", filter === f ? "border-tide bg-tide/10" : "border-line text-muted")}>
            {CATEGORY_LABELS[f]}
          </button>
        ))}
      </div>
      {games.length === 0 && <p className="text-muted">Aucun jeu ne correspond à ce filtre pour le moment.</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {games.map((g) => (
          <li key={g.id}>
            <Link href={`/play/${g.id}`} className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)] border border-line bg-panel/80 hover:border-muted">
              <GameArt game={g} />
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted">{UNIVERSES[g.universe].name}</p>
                    <h2 className="font-display text-lg font-semibold">{g.name}</h2>
                  </div>
                  <Chip tone={g.relation === "coop" ? "tide" : "ember"}>{g.relation === "coop" ? "Ensemble" : "L'un contre l'autre"}</Chip>
                </div>
                <p className="text-sm text-muted">{g.tagline}</p>
                <p className="mt-auto pt-2 text-xs text-faint">
                  {g.durationMinutes[0]}–{g.durationMinutes[1]} min • {g.timing === "realtime" ? "En direct" : "À votre rythme"} • {g.progress.played} partie{g.progress.played > 1 ? "s" : ""} jouée{g.progress.played > 1 ? "s" : ""}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <section className="rounded-2xl border border-dashed border-line p-5">
        <h2 className="font-semibold">Dans les prochaines versions</h2>
        <p className="mt-1 text-sm text-muted">Ces jeux sont conçus mais pas encore jouables.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {["Time Breakers", "Escape Protocol", "Two Kingdoms", "Territory", "Crazy Kitchen", "Draw & Guess", "Undercover", "Mystery Box"].map((n) => (
            <NotYet key={n}>{n}</NotYet>
          ))}
        </div>
      </section>
    </div>
  );
}

