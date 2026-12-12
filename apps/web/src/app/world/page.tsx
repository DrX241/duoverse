"use client";
import clsx from "clsx";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { canPlace, isLand, MATERIALS, WORLD_SIZE, type MaterialId, type WorldCatalogItem } from "@duoverse/engine";
import { api } from "@/lib/api";
import { useDuo, useMe } from "@/lib/hooks";
import { Button, Chip, ErrorBox, Loading, Panel, SectionTitle } from "@/components/ui";

interface WorldDTO {
  world: { name: string; style: string; version: number };
  placements: { id: string; itemId: string; x: number; y: number; placedById: string | null }[];
  projects: { id: string; itemId: string; x: number; y: number; contributors: string[] }[];
  coins: number;
  inventory: Record<string, number>;
  duoLevel: number;
  catalog: WorldCatalogItem[];
}

type Mode = { kind: "idle" } | { kind: "place"; item: WorldCatalogItem } | { kind: "move"; placementId: string; item: WorldCatalogItem } | { kind: "selected"; placementId: string };

const STYLES: Record<string, { water: string; land: string; name: string }> = {
  lagoon: { water: "#123a63", land: "#2f6b4f", name: "Lagon" },
  sunset: { water: "#3a1f4f", land: "#6b4a2f", name: "Couchant" },
  aurora: { water: "#0f2a3a", land: "#2a4f6b", name: "Aurore" },
};

export default function WorldPage() {
  const { data: me } = useMe();
  const { data: duoData } = useDuo();
  const { data, error, isLoading, mutate } = useSWR<WorldDTO>(duoData?.duo ? "/api/world" : null);
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"nature" | "decoration" | "building">("nature");

  const occupied = useMemo(() => {
    const map = new Map<string, { id: string; itemId: string; origin: boolean; project?: boolean }>();
    if (!data) return map;
    const all = [...data.placements.map((p) => ({ ...p, project: false })), ...data.projects.map((p) => ({ ...p, placedById: null, project: true }))];
    for (const p of all) {
      const item = data.catalog.find((c) => c.id === p.itemId);
      const size = item?.size ?? 1;
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) map.set(`${p.x + dx},${p.y + dy}`, { id: p.id, itemId: p.itemId, origin: dx === 0 && dy === 0, project: p.project });
    }
    return map;
  }, [data]);

  if (!duoData) return <Loading />;
  if (!duoData.duo) return <ErrorBox message="Formez votre duo pour débloquer votre île." />;
  if (isLoading || !data) return error ? <ErrorBox message={error.message} onRetry={() => mutate()} /> : <Loading />;

  const style = STYLES[data.world.style] ?? STYLES.lagoon;
  const catalog = data.catalog.filter((c) => c.kind === tab);

  function affordable(item: WorldCatalogItem) {
    if (!data) return false;
    if (data.coins < item.cost.coins) return false;
    return Object.entries(item.cost.materials ?? {}).every(([m, q]) => (data.inventory[m] ?? 0) >= (q ?? 0));
  }

  async function run(fn: () => Promise<WorldDTO>) {
    setBusy(true);
    setErr(null);
    try {
      await mutate(await fn(), { revalidate: false });
      setMode({ kind: "idle" });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onTile(x: number, y: number) {
    if (!data || busy) return;
    const here = occupied.get(`${x},${y}`);
    if (mode.kind === "place") {
      const path = mode.item.project ? "/api/world/projects" : "/api/world/placements";
      return run(() => api(path, { body: { itemId: mode.item.id, x, y } }));
    }
    if (mode.kind === "move") return run(() => api(`/api/world/placements/${mode.placementId}`, { method: "PATCH", body: { x, y } }));
    if (here && !here.project) setMode({ kind: "selected", placementId: here.id });
    else setMode({ kind: "idle" });
  }

  function previewOk(x: number, y: number) {
    if (!data) return false;
    if (mode.kind === "place") return canPlace([...data.placements, ...data.projects], mode.item, x, y).ok;
    if (mode.kind === "move") return canPlace([...data.placements, ...data.projects], mode.item, x, y, mode.placementId).ok;
    return false;
  }

  const selected = mode.kind === "selected" ? data.placements.find((p) => p.id === mode.placementId) : null;
  const selectedItem = selected ? data.catalog.find((c) => c.id === selected.itemId) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{data.world.name}</h1>
          <p className="text-sm text-muted">Synchronisée en direct avec ton duo. Niveau de duo {data.duoLevel}.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Chip tone="gold">{data.coins} étincelles</Chip>
          {(Object.keys(MATERIALS) as MaterialId[]).map((m) => (
            <Chip key={m}>
              {MATERIALS[m].glyph} {data.inventory[m] ?? 0} <span className="sr-only">{MATERIALS[m].name}</span>
            </Chip>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div>
          <div
            className="grid touch-manipulation gap-[3px] rounded-[1.5rem] p-2 sm:p-3"
            style={{ gridTemplateColumns: `repeat(${WORLD_SIZE.w}, minmax(0, 1fr))`, background: style.water }}
            role="grid"
            aria-label="Carte de l'île"
          >
            {Array.from({ length: WORLD_SIZE.h }).map((_, y) =>
              Array.from({ length: WORLD_SIZE.w }).map((__, x) => {
                const land = isLand(x, y);
                const here = occupied.get(`${x},${y}`);
                const item = here ? data.catalog.find((c) => c.id === here.itemId) : null;
                const placing = mode.kind === "place" || mode.kind === "move";
                const ok = placing && land && previewOk(x, y);
                const isSel = mode.kind === "selected" && here?.id === mode.placementId;
                return (
                  <button
                    key={`${x}-${y}`}
                    role="gridcell"
                    onClick={() => land && onTile(x, y)}
                    disabled={!land}
                    aria-label={land ? (item ? `${item.name}${here?.project ? " (projet en attente)" : ""}, case ${x + 1}-${y + 1}` : `Terrain libre, case ${x + 1}-${y + 1}`) : "Eau"}
                    className={clsx(
                      "relative grid aspect-square place-items-center rounded-md text-base sm:text-2xl",
                      land ? "cursor-pointer" : "cursor-default opacity-0",
                      ok && "ring-2 ring-ok",
                      isSel && "ring-2 ring-tide",
                      here?.project && "opacity-60",
                    )}
                    style={{ background: land ? style.land : "transparent" }}
                  >
                    {here?.origin && item && <span className={clsx(item.size === 2 && "absolute top-0 left-0 grid h-[calc(200%+3px)] w-[calc(200%+3px)] place-items-center text-3xl sm:text-5xl", "z-10 pointer-events-none")}>{item.glyph}</span>}
                  </button>
                );
              }),
            )}
          </div>
          <p className="mt-2 text-sm text-muted">
            {mode.kind === "place" && `Touchez une case verte pour placer : ${mode.item.name}.`}
            {mode.kind === "move" && `Touchez la nouvelle case pour déplacer : ${mode.item.name}.`}
            {mode.kind === "idle" && "Choisissez un élément à construire, ou touchez un élément de l'île pour le déplacer ou le ranger."}
            {mode.kind === "selected" && selectedItem && `Sélection : ${selectedItem.name}.`}
          </p>
          {mode.kind !== "idle" && (
            <div className="mt-2 flex flex-wrap gap-2">
              {selected && selectedItem && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setMode({ kind: "move", placementId: selected.id, item: selectedItem })}>
                    Déplacer
                  </Button>
                  <Button size="sm" variant="danger" loading={busy} onClick={() => run(() => api(`/api/world/placements/${selected.id}`, { method: "DELETE" }))}>
                    Ranger (+{Math.floor(selectedItem.cost.coins / 2)} étincelles)
                  </Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={() => setMode({ kind: "idle" })}>
                Annuler
              </Button>
            </div>
          )}
          {err && (
            <div className="mt-3">
              <ErrorBox message={err} />
            </div>
          )}
        </div>

        <Panel>
          <SectionTitle>Construire</SectionTitle>
          <div className="mb-3 flex gap-1 rounded-full bg-abyss-2 p-1" role="tablist">
            {(["nature", "decoration", "building"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={clsx("flex-1 rounded-full px-2 py-1.5 text-sm", tab === k ? "bg-panel-2 text-ink" : "text-muted")}>
                {k === "nature" ? "Nature" : k === "decoration" ? "Déco" : "Bâtiments"}
              </button>
            ))}
          </div>
          <ul className="flex flex-col gap-2">
            {catalog.map((item) => {
              const owned = data.placements.some((p) => p.itemId === item.id);
              const project = data.projects.find((p) => p.itemId === item.id);
              const locked = data.duoLevel < item.minDuoLevel;
              const disabled = locked || (item.unique && owned) || (!project && !affordable(item)) || (project?.contributors.includes(me?.user.id ?? ""));
              return (
                <li key={item.id} className="rounded-xl bg-abyss-2 p-3">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl" aria-hidden>
                      {item.glyph}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {item.name} {item.project && <Chip tone="tide">Projet commun</Chip>}
                      </p>
                      <p className="text-xs text-muted">{item.description}</p>
                      <p className="mt-1 text-xs text-faint">
                        {item.cost.coins} étincelles
                        {Object.entries(item.cost.materials ?? {}).map(([m, q]) => ` + ${q} ${MATERIALS[m as MaterialId].glyph}`)}
                        {locked && `, niveau ${item.minDuoLevel} requis`}
                      </p>
                      {project && <p className="mt-1 text-xs text-tide">{project.contributors.includes(me?.user.id ?? "") ? "Tu as contribué. En attente de ton duo." : "Ton duo a lancé ce projet : contribue pour le construire !"}</p>}
                    </div>
                  </div>
                  <div className="mt-2">
                    {item.unique && owned ? (
                      <Chip tone="ok">Construit</Chip>
                    ) : project && !project.contributors.includes(me?.user.id ?? "") ? (
                      <Button size="sm" variant="duo" loading={busy} disabled={!affordable(item)} onClick={() => run(() => api("/api/world/projects", { body: { itemId: item.id, x: project.x, y: project.y } }))}>
                        Contribuer et construire
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" disabled={!!disabled} onClick={() => setMode({ kind: "place", item })}>
                        {item.project ? "Lancer le projet" : "Placer"}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <Panel>
        <SectionTitle>Style de l'île</SectionTitle>
        <div className="flex flex-wrap gap-2">
          {Object.entries(STYLES).map(([k, s]) => (
            <Button key={k} size="sm" variant={data.world.style === k ? "primary" : "secondary"} onClick={() => run(() => api("/api/world", { method: "PATCH", body: { style: k } }))}>
              {s.name}
            </Button>
          ))}
        </div>
        <p className="mt-3 text-xs text-faint">Animaux virtuels, intérieurs de maison et nouvelles îles arriveront dans une prochaine version.</p>
      </Panel>
    </div>
  );
}
