"use client";
import clsx from "clsx";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { HiddenOrders } from "@duoverse/engine";
import { Button, ErrorBox, Panel } from "@/components/ui";
import { SEAT_SHAPES, SEAT_COLORS } from "@/lib/format";
import type { BoardProps } from "../types";

type View = HiddenOrders.HOView;
type Unit = HiddenOrders.HOUnit;
type Order = HiddenOrders.HOOrder;
type Coord = HiddenOrders.Coord;
type Kind = HiddenOrders.HOUnitKind;
type Tool = "move" | "attack" | null;

const STATS = HiddenOrders.UNIT_STATS;
/** Units are drawn as their initial, in the seat colour and shape. */
const GLYPH: Record<Kind, string> = { knight: "C", archer: "A", scout: "É" };
const onSeat = (seat: number) => (seat === 1 ? "var(--color-ink)" : "#fff");
const ORDER_LABEL: Record<Order["kind"], string> = {
  move: "Déplacer",
  attack: "Attaquer",
  defend: "Défendre",
  hold: "Attendre",
};

const same = (a: Coord, b: Coord) => a[0] === b[0] && a[1] === b[1];
const ck = (x: number, y: number) => `${x},${y}`;
const seatColor = (seat: number) => SEAT_COLORS[seat] ?? "var(--color-tide)";

function describeOrder(o: Order) {
  if (o.kind === "move") return `Déplacer → ${o.path.map((c) => `(${c[0]},${c[1]})`).join(" → ")}`;
  if (o.kind === "attack") return `Attaquer (${o.target[0]},${o.target[1]})`;
  return ORDER_LABEL[o.kind];
}

/** Normalised, comparable form of a list of orders (holds are implicit). */
function signature(orders: Order[] | null | undefined) {
  if (!orders) return "";
  return JSON.stringify(
    orders.filter((o) => o.kind !== "hold").sort((a, b) => a.unitId.localeCompare(b.unitId)),
  );
}

export default function HiddenOrdersBoard(props: BoardProps<View>) {
  const { view, members, sendAction, actionError, clearActionError, paused } = props;
  const mySeat = view.me;
  const isPlayer = mySeat >= 0;

  const nameOf = (seat: number) =>
    members.find((m) => m.seat === seat)?.displayName ?? view.players.find((p) => p.seat === seat)?.name ?? `Joueur ${seat + 1}`;

  // ───────── Draft (client-side only) ─────────
  const [draft, setDraft] = useState<Record<string, Order>>({});
  const [draftRound, setDraftRound] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showReplay, setShowReplay] = useState(false);
  const [focus, setFocus] = useState<Coord>([3, 3]);

  // Reset the draft whenever a new round opens (seeded with what was already submitted).
  useEffect(() => {
    if (draftRound === view.round) return;
    const next: Record<string, Order> = {};
    for (const o of view.myOrders ?? []) if (o.kind !== "hold") next[o.unitId] = o;
    setDraft(next);
    setDraftRound(view.round);
    setSelected(null);
    setTool(null);
  }, [view.round, view.myOrders, draftRound]);

  // Show the replay automatically right after a new resolution.
  const lastResolved = view.lastResolution?.round ?? 0;
  const seenResolution = useRef(lastResolved);
  useEffect(() => {
    if (lastResolved > seenResolution.current) {
      seenResolution.current = lastResolved;
      setShowReplay(true);
    }
  }, [lastResolved]);

  const aliveUnits = view.units.filter((u) => u.alive);
  const myUnits = aliveUnits.filter((u) => u.seat === mySeat);
  const unitAt = useMemo(() => {
    const m = new Map<string, Unit>();
    for (const u of view.units) if (u.alive) m.set(ck(u.x, u.y), u);
    return m;
  }, [view.units]);
  const obstacleSet = useMemo(() => new Set(view.obstacles.map((c) => ck(c[0], c[1]))), [view.obstacles]);
  const isObstacle = (x: number, y: number) => obstacleSet.has(ck(x, y));
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < view.w && y < view.h;

  const selUnit = myUnits.find((u) => u.id === selected) ?? null;
  const selOrder = selUnit ? draft[selUnit.id] : undefined;
  const movePath: Coord[] = selOrder?.kind === "move" ? selOrder.path : [];

  // Guidance only — the server re-validates everything.
  const guide = useMemo(() => {
    const cells = new Set<string>();
    if (!selUnit || !tool) return cells;
    const stats = STATS[selUnit.kind];
    if (tool === "move") {
      if (movePath.length >= stats.move) return cells;
      const [lx, ly] = movePath.length ? movePath[movePath.length - 1] : [selUnit.x, selUnit.y];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = lx + dx;
        const ny = ly + dy;
        if (inBounds(nx, ny) && !isObstacle(nx, ny)) cells.add(ck(nx, ny));
      }
    } else {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let i = 1; i <= stats.range; i++) {
          const nx = selUnit.x + dx * i;
          const ny = selUnit.y + dy * i;
          if (!inBounds(nx, ny) || isObstacle(nx, ny)) break;
          cells.add(ck(nx, ny));
        }
      }
    }
    return cells;
  }, [selUnit, tool, movePath, obstacleSet, view.w, view.h]);

  const canPlan = isPlayer && !view.finished && !paused;

  function setOrder(unitId: string, o: Order | null) {
    setDraft((d) => {
      const n = { ...d };
      if (o) n[unitId] = o;
      else delete n[unitId];
      return n;
    });
  }

  function selectUnit(id: string | null) {
    setSelected(id);
    setTool(null);
  }

  function chooseTool(t: Exclude<Order["kind"], "hold"> | "hold") {
    if (!selUnit) return;
    if (t === "defend") {
      setOrder(selUnit.id, { unitId: selUnit.id, kind: "defend" });
      setTool(null);
    } else if (t === "hold") {
      setOrder(selUnit.id, null);
      setTool(null);
    } else if (t === "move") {
      setOrder(selUnit.id, { unitId: selUnit.id, kind: "move", path: [] });
      setTool("move");
    } else {
      setTool("attack");
    }
  }

  function onCell(x: number, y: number) {
    setFocus([x, y]);
    if (!canPlan) return;
    const k = ck(x, y);
    if (selUnit && tool === "move") {
      const last = movePath[movePath.length - 1];
      if (last && same(last, [x, y])) {
        setOrder(selUnit.id, { unitId: selUnit.id, kind: "move", path: movePath.slice(0, -1) });
        return;
      }
      if (guide.has(k)) {
        const path = [...movePath, [x, y] as Coord];
        setOrder(selUnit.id, { unitId: selUnit.id, kind: "move", path });
        if (path.length >= STATS[selUnit.kind].move) setTool(null);
        return;
      }
    }
    if (selUnit && tool === "attack" && guide.has(k)) {
      setOrder(selUnit.id, { unitId: selUnit.id, kind: "attack", target: [x, y] });
      setTool(null);
      return;
    }
    const u = unitAt.get(k);
    if (u && u.seat === mySeat) selectUnit(u.id === selected ? null : u.id);
    else if (!tool) selectUnit(null);
  }

  const finalOrders: Order[] = myUnits
    .map((u) => draft[u.id])
    .filter((o): o is Order => !!o && !(o.kind === "move" && o.path.length === 0));
  const me = view.players.find((p) => p.seat === mySeat);
  const submitted = !!view.myOrders;
  const dirty = signature(finalOrders) !== signature(view.myOrders);
  const emptyMoves = myUnits.filter((u) => draft[u.id]?.kind === "move" && (draft[u.id] as { path: Coord[] }).path.length === 0);

  async function submit() {
    clearActionError();
    setSubmitting(true);
    try {
      await sendAction({ type: "submit", round: view.round, orders: finalOrders } satisfies HiddenOrders.HOAction);
      setSelected(null);
      setTool(null);
    } catch {
      // The platform surfaces the error through actionError.
    } finally {
      setSubmitting(false);
    }
  }

  // ───────── Keyboard: roving focus on the grid ─────────
  const cellRefs = useRef(new Map<string, HTMLButtonElement>());
  function onGridKey(e: KeyboardEvent<HTMLDivElement>) {
    const d: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (e.key === "Escape") {
      if (tool) setTool(null);
      else selectUnit(null);
      return;
    }
    const delta = d[e.key];
    if (!delta) return;
    e.preventDefault();
    const nx = Math.min(view.w - 1, Math.max(0, focus[0] + delta[0]));
    const ny = Math.min(view.h - 1, Math.max(0, focus[1] + delta[1]));
    setFocus([nx, ny]);
    cellRefs.current.get(ck(nx, ny))?.focus();
  }

  // ───────── Replay overlay data ─────────
  const res = view.lastResolution;
  const replay = showReplay && res ? res : null;
  const unitById = (id: string) => view.units.find((u) => u.id === id);
  const deadHere = new Map<string, Unit>();
  if (replay) for (const d of replay.deaths) {
    const u = unitById(d.unitId);
    if (u) deadHere.set(ck(u.x, u.y), u);
  }
  const pointRelics = new Set(replay?.points.map((p) => ck(p.relic[0], p.relic[1])) ?? []);

  const partnerSeat = mySeat === 0 ? 1 : 0;
  const partnerSubmitted = view.players.find((p) => p.seat === partnerSeat)?.submitted ?? false;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* ───────── Header ───────── */}
      <Panel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">
            Tour {Math.min(view.round, view.maxRounds)} <span className="text-muted">/ {view.maxRounds}</span>
          </h2>
          <span className="text-sm text-muted">Objectif : {view.targetScore} points</span>
        </div>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Scores">
          {[0, 1].map((seat) => {
            const p = view.players.find((pl) => pl.seat === seat);
            return (
              <li key={seat} className="flex items-center gap-3 rounded-2xl bg-abyss px-3 py-2.5">
                <span className={clsx("h-3 w-3 shrink-0", SEAT_SHAPES[seat] ?? "rounded-full")} style={{ background: seatColor(seat) }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {nameOf(seat)}
                    {seat === mySeat && <span className="font-normal text-muted"> (toi)</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {view.finished ? "Partie terminée" : p?.submitted ? "Ordres envoyés" : "Réfléchit…"}
                  </p>
                </div>
                <span className="font-display text-xl tabular-nums" style={{ color: seat === 1 ? "var(--color-ember-ink)" : seatColor(seat) }}>
                  {view.scores[seat] ?? 0}
                  <span className="sr-only"> points sur {view.targetScore}</span>
                </span>
              </li>
            );
          })}
        </ul>
        {!view.finished && (
          <p className="text-xs text-faint">
            Partie asynchrone : ton ou ta partenaire peut répondre plus tard. Tu peux fermer l'application, la partie est
            sauvegardée.
          </p>
        )}
        {view.finished && (
          <p role="status" className="rounded-2xl bg-gold/10 px-4 py-2.5 text-sm font-bold text-gold">
            Partie terminée : {view.endReason || "fin de partie"}.
          </p>
        )}
      </Panel>

      {actionError && (
        <div className="flex flex-col gap-2">
          <ErrorBox message={actionError} />
          <button className="self-end text-xs text-muted underline hover:text-ink" onClick={clearActionError}>
            Masquer l'erreur
          </button>
        </div>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* ───────── Board ───────── */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted" aria-live="polite">
              {!canPlan
                ? paused
                  ? "Partie en pause."
                  : view.finished
                    ? "Plateau final."
                    : "Tu observes la partie."
                : selUnit
                  ? tool === "move"
                    ? `Clique les cases du chemin (${movePath.length}/${STATS[selUnit.kind].move}). Reclique la dernière pour l'annuler.`
                    : tool === "attack"
                      ? "Choisis la case visée (en surbrillance)."
                      : `${STATS[selUnit.kind].name} sélectionné : choisis un ordre.`
                  : "Sélectionne une de tes unités."}
            </p>
            {res && (
              <Button size="sm" variant={showReplay ? "primary" : "secondary"} aria-pressed={showReplay} onClick={() => setShowReplay((v) => !v)}>
                {showReplay ? "Masquer le dernier tour" : "Voir le dernier tour"}
              </Button>
            )}
          </div>

          <div className="mx-auto w-full max-w-[34rem]">
            <div className="relative">
              <div
                role="group"
                aria-label={`Plateau ${view.w} × ${view.h}. Flèches pour se déplacer, Entrée pour agir, Échap pour annuler.`}
                className="grid gap-[3px] rounded-[1.25rem] bg-abyss-2 p-[3px]"
                style={{ gridTemplateColumns: `repeat(${view.w}, minmax(0, 1fr))` }}
                onKeyDown={onGridKey}
              >
                {Array.from({ length: view.h }, (_, y) =>
                  Array.from({ length: view.w }, (_, x) => {
                    const k = ck(x, y);
                    const u = unitAt.get(k);
                    const obstacle = isObstacle(x, y);
                    const relic = view.relics.some((r) => r[0] === x && r[1] === y);
                    const relicOwner = relic && u ? u.seat : null;
                    const guided = guide.has(k);
                    const inPath = movePath.some((c) => same(c, [x, y]));
                    const isSel = u && u.id === selected;
                    const dead = deadHere.get(k);
                    const isFocus = focus[0] === x && focus[1] === y;
                    const draftOrder = u ? draft[u.id] : undefined;
                    let label = `Case ${x},${y}`;
                    if (obstacle) label += ", obstacle";
                    if (relic) label += relicOwner !== null ? `, relique tenue par ${nameOf(relicOwner)}` : ", relique libre";
                    if (u) label += `, ${STATS[u.kind].name} de ${nameOf(u.seat)}, ${u.hp} PV sur ${u.maxHp}`;
                    if (u && u.seat === mySeat && draftOrder) label += `, ordre : ${describeOrder(draftOrder)}`;
                    if (guided) label += tool === "attack" ? ", cible possible" : ", pas possible";
                    if (dead) label += `, ${STATS[dead.kind].name} éliminé au dernier tour`;
                    return (
                      <button
                        key={k}
                        ref={(el) => {
                          if (el) cellRefs.current.set(k, el);
                          else cellRefs.current.delete(k);
                        }}
                        type="button"
                        tabIndex={isFocus ? 0 : -1}
                        aria-label={label}
                        aria-pressed={u && u.seat === mySeat ? !!isSel : undefined}
                        onClick={() => onCell(x, y)}
                        onFocus={() => setFocus([x, y])}
                        className={clsx(
                          "relative aspect-square min-w-0 rounded-[6px] text-center transition-colors focus-visible:z-10",
                          obstacle ? "bg-[#9aa0b4]" : "bg-panel",
                          guided && tool === "move" && "bg-tide/20 ring-1 ring-tide/60 ring-inset",
                          guided && tool === "attack" && "bg-danger/15 ring-1 ring-danger/60 ring-inset",
                          inPath && "bg-tide/25",
                          isSel && "ring-2 ring-ink ring-inset",
                        )}
                      >
                        {relic && (
                          <span
                            aria-hidden
                            className={clsx(
                              "absolute inset-[18%] rounded-full",
                              pointRelics.has(k) && "animate-pulse",
                            )}
                            style={{
                                                            background: relicOwner !== null ? `${seatColor(relicOwner)}40` : "#ffd75e",
                            }}
                          />
                        )}
                        {relic && !u && (
                          <span aria-hidden className="absolute inset-0 grid place-items-center text-[clamp(10px,3vw,18px)] text-ink">
                            ◆
                          </span>
                        )}
                        {u && (
                          <span
                            aria-hidden
                            className={clsx("absolute inset-[8%] flex flex-col items-center justify-center", u.seat === 1 ? "rounded-[28%]" : "rounded-full")}
                            style={{ background: seatColor(u.seat), color: onSeat(u.seat) }}
                          >
                            <span className="text-[clamp(12px,4vw,22px)] leading-none font-black">{GLYPH[u.kind]}</span>
                            <span className="mt-[2px] flex gap-[2px]">
                              {Array.from({ length: u.maxHp }, (_, i) => (
                                <span
                                  key={i}
                                  className="h-[4px] w-[4px] rounded-full sm:h-[5px] sm:w-[5px]"
                                  style={{ background: onSeat(u.seat), opacity: i < u.hp ? 1 : 0.3 }}
                                />
                              ))}
                            </span>
                            {u.seat === mySeat && draftOrder?.kind === "defend" && (
                              <span className="absolute -top-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-ink text-[9px] font-black text-white" title="Défense">D</span>
                            )}
                          </span>
                        )}
                        {dead && !u && (
                          <span aria-hidden className="absolute inset-0 grid place-items-center text-[clamp(12px,4vw,22px)] opacity-80">
                            ×
                          </span>
                        )}
                        {inPath && !u && (
                          <span aria-hidden className="absolute inset-0 grid place-items-center text-xs font-semibold text-tide">
                            {movePath.findIndex((c) => same(c, [x, y])) + 1}
                          </span>
                        )}
                      </button>
                    );
                  }),
                )}
              </div>
              <Overlay
                view={view}
                draft={canPlan ? Object.values(draft) : []}
                mySeat={mySeat}
                replay={replay}
              />
            </div>
            <Legend />
          </div>

          {replay && (
            <Panel className="flex flex-col gap-2">
              <h3 className="font-display text-sm font-semibold">Résolution du tour {replay.round}</h3>
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted">
                {replay.log.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
                {replay.log.length === 0 && <li>Rien ne s'est passé.</li>}
              </ol>
            </Panel>
          )}
        </div>

        {/* ───────── Orders panel ───────── */}
        <aside className="flex min-w-0 flex-col gap-4" aria-label="Mes ordres">
          {isPlayer && !view.finished && (
            <Panel className="flex flex-col gap-3">
              <h3 className="font-display text-base font-semibold">Mes ordres secrets</h3>

              {selUnit && (
                <div className="flex flex-col gap-2 rounded-2xl bg-abyss p-3" role="group" aria-label={`Ordre pour ${STATS[selUnit.kind].name}`}>
                  <p className="text-sm">
                    <span aria-hidden>{GLYPH[selUnit.kind]} </span>
                    <strong>{STATS[selUnit.kind].name}</strong>{" "}
                    <span className="text-muted">
                      , {selUnit.hp}/{selUnit.maxHp} PV, dépl. {STATS[selUnit.kind].move}, portée {STATS[selUnit.kind].range}, {STATS[selUnit.kind].dmg} dégât(s)
                    </span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["move", "attack", "defend", "hold"] as const).map((t) => {
                      const active =
                        (t === "move" || t === "attack") && tool === t
                          ? true
                          : !tool && (selOrder?.kind ?? "hold") === t;
                      return (
                        <Button key={t} size="sm" variant={active ? "primary" : "secondary"} aria-pressed={active} disabled={!canPlan} onClick={() => chooseTool(t)}>
                          {ORDER_LABEL[t]}
                        </Button>
                      );
                    })}
                  </div>
                  {tool && (
                    <Button size="sm" variant="ghost" onClick={() => setTool(null)}>
                      Terminer la sélection
                    </Button>
                  )}
                </div>
              )}

              <ul className="flex flex-col gap-2">
                {myUnits.map((u) => {
                  const o = draft[u.id];
                  const empty = o?.kind === "move" && o.path.length === 0;
                  return (
                    <li key={u.id} className={clsx("flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm", u.id === selected ? "bg-ion/15" : "bg-abyss")}>
                      <span aria-hidden className={clsx("grid h-8 w-8 shrink-0 place-items-center text-sm font-black", mySeat === 1 ? "rounded-[28%]" : "rounded-full")} style={{ background: seatColor(mySeat), color: onSeat(mySeat) }}>{GLYPH[u.kind]}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{STATS[u.kind].name}</p>
                        <p className="truncate text-xs text-muted">
                          {!o || empty ? "Attendre (par défaut)" : describeOrder(o)}
                        </p>
                      </div>
                      <Button size="sm" variant="ghost" disabled={!canPlan} onClick={() => selectUnit(u.id)} aria-label={`Modifier l'ordre du ${STATS[u.kind].name}`}>
                        Modifier
                      </Button>
                      {o && (
                        <Button size="sm" variant="ghost" disabled={!canPlan} onClick={() => setOrder(u.id, null)} aria-label={`Retirer l'ordre du ${STATS[u.kind].name}`}>
                          ×
                        </Button>
                      )}
                    </li>
                  );
                })}
                {myUnits.length === 0 && <li className="text-sm text-muted">Tu n'as plus d'unité.</li>}
              </ul>
              <p className="text-xs text-faint">Les unités sans ordre attendent sur place.</p>
              {emptyMoves.length > 0 && (
                <p className="text-xs text-gold">Un déplacement sans chemin sera envoyé comme « Attendre ».</p>
              )}

              <Button variant="duo" loading={submitting} disabled={!canPlan || (submitted && !dirty)} onClick={submit}>
                {submitted ? (dirty ? "Mettre à jour mes ordres" : "Ordres envoyés") : "Envoyer mes ordres secrets"}
              </Button>
              <p className="text-xs text-muted" aria-live="polite">
                {submitted
                  ? partnerSubmitted
                    ? "Les deux joueurs ont envoyé leurs ordres."
                    : `En attente de ${nameOf(partnerSeat)}. Tu peux encore modifier tes ordres tant que le tour n'est pas résolu.`
                  : me?.submitted === false && partnerSubmitted
                    ? `${nameOf(partnerSeat)} a déjà envoyé ses ordres : à toi de jouer.`
                    : "Tes ordres restent secrets jusqu'à la résolution."}
              </p>
            </Panel>
          )}

          {view.history.length > 0 && (
            <details className="group rounded-[var(--radius-panel)] bg-panel p-4">
              <summary className="cursor-pointer text-sm font-semibold">
                Historique des tours ({view.history.length})
              </summary>
              <div className="mt-3 flex flex-col gap-3">
                {[...view.history].reverse().map((r) => (
                  <div key={r.round}>
                    <p className="text-sm font-medium">
                      Tour {r.round} <span className="text-muted">· {r.scores[0]} – {r.scores[1]}</span>
                    </p>
                    <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted">
                      {r.log.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                      {r.log.length === 0 && <li>Rien ne s'est passé.</li>}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="Légende">
      {(Object.keys(GLYPH) as Kind[]).map((k) => (
        <li key={k}>
          <span aria-hidden>{GLYPH[k]}</span> {STATS[k].name}
        </li>
      ))}
      <li>
        <span aria-hidden className="text-gold">◆</span> Relique (+1 par tour)
      </li>
      <li>
        <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-[#9aa0b4]" /> Obstacle
      </li>
    </ul>
  );
}

/** SVG overlay in cell units: drafted orders and last-round replay. */
function Overlay({
  view,
  draft,
  mySeat,
  replay,
}: {
  view: View;
  draft: Order[];
  mySeat: number;
  replay: HiddenOrders.HOResolution | null;
}) {
  const unit = (id: string) => view.units.find((u) => u.id === id);
  const c = (v: number) => v + 0.5;
  const pts = (list: Coord[]) => list.map((p) => `${c(p[0])},${c(p[1])}`).join(" ");
  const color = seatColor(mySeat);
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-[3px]"
      viewBox={`0 0 ${view.w} ${view.h}`}
      preserveAspectRatio="none"
    >
      <defs>
        {["draft", "seat0", "seat1", "atk"].map((id) => (
          <marker key={id} id={`ho-arrow-${id}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
            <path
              d="M0,0 L10,5 L0,10 z"
              fill={id === "draft" ? color : id === "atk" ? "var(--color-danger)" : seatColor(id === "seat0" ? 0 : 1)}
            />
          </marker>
        ))}
      </defs>

      {replay?.moves.map((m) => {
        const u = unit(m.unitId);
        if (!u || m.path.length === 0) return null;
        return (
          <polyline
            key={`rm-${m.unitId}`}
            points={pts([m.from, ...m.path])}
            fill="none"
            stroke={seatColor(u.seat)}
            strokeWidth={0.08}
            strokeOpacity={0.9}
            markerEnd={`url(#ho-arrow-seat${u.seat === 1 ? 1 : 0})`}
          />
        );
      })}
      {replay?.moves
        .filter((m) => m.result !== "ok")
        .map((m) => (
          <circle key={`rb-${m.unitId}`} cx={c(m.to[0])} cy={c(m.to[1])} r={0.44} fill="none" stroke="var(--color-gold)" strokeWidth={0.05} strokeDasharray="0.1 0.08" />
        ))}
      {replay?.attacks.map((a) => {
        const u = unit(a.unitId);
        if (!u) return null;
        const hit = a.result === "hit" || a.result === "defended";
        return (
          <g key={`ra-${a.unitId}`}>
            <line
              x1={c(u.x)}
              y1={c(u.y)}
              x2={c(a.target[0])}
              y2={c(a.target[1])}
              stroke="var(--color-danger)"
              strokeWidth={0.06}
              strokeDasharray="0.12 0.08"
              markerEnd="url(#ho-arrow-atk)"
            />
            <text x={c(a.target[0])} y={a.target[1] + 0.32} textAnchor="middle" fontSize={0.28} fill={hit ? "var(--color-danger)" : "var(--color-muted)"} fontWeight={700}>
              {hit ? `−${a.damage}` : a.result === "blocked" ? "bloqué" : "raté"}
            </text>
          </g>
        );
      })}

      {draft.map((o) => {
        const u = unit(o.unitId);
        if (!u) return null;
        if (o.kind === "move" && o.path.length > 0)
          return (
            <polyline
              key={`dm-${o.unitId}`}
              points={pts([[u.x, u.y], ...o.path])}
              fill="none"
              stroke={color}
              strokeWidth={0.1}
              strokeDasharray="0.15 0.1"
              strokeLinecap="round"
              markerEnd="url(#ho-arrow-draft)"
            />
          );
        if (o.kind === "attack")
          return (
            <g key={`da-${o.unitId}`}>
              <line x1={c(u.x)} y1={c(u.y)} x2={c(o.target[0])} y2={c(o.target[1])} stroke="var(--color-danger)" strokeWidth={0.07} strokeOpacity={0.85} />
              <circle cx={c(o.target[0])} cy={c(o.target[1])} r={0.3} fill="none" stroke="var(--color-danger)" strokeWidth={0.07} />
              <circle cx={c(o.target[0])} cy={c(o.target[1])} r={0.06} fill="var(--color-danger)" />
            </g>
          );
        return null;
      })}
    </svg>
  );
}
