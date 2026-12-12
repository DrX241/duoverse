"use client";
import clsx from "clsx";
import { memo, useCallback, useMemo, useRef, useState, type HTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import type { BlindAndGuide, GameEvent } from "@duoverse/engine";
import { Button, Chip } from "@/components/ui";
import { clockText } from "@/lib/format";
import type { BoardProps } from "../types";
import { DPad, useDirectionKeys, useSwipe, type Dir } from "./DPad";
import { ActionError, BoardOverlays, Toasts, useEventToasts } from "./shared";

type View = BlindAndGuide.BGView;
type WalkerView = BlindAndGuide.BGWalkerView;
type GuideView = BlindAndGuide.BGGuideView;
type PingKind = BlindAndGuide.BGPingKind;

const PING_META: Record<PingKind, { label: string; glyph: string; ring: string; bg: string }> = {
  go: { label: "Par ici", glyph: "➤", ring: "ring-tide", bg: "bg-tide/35" },
  danger: { label: "Danger", glyph: "⚠", ring: "ring-danger", bg: "bg-danger/35" },
  crystal: { label: "Cristal", glyph: "💎", ring: "ring-gold", bg: "bg-gold/30" },
};

/** Client-side throttle for held keys only (the server enforces its own cooldown). */
const MOVE_THROTTLE_MS = 130;

type Terrain = "fog" | "floor" | "wall" | "shift-open" | "shift-closed";

interface CellInfo {
  terrain: Terrain;
  walker: boolean;
  crystal: boolean;
  sentinel: boolean;
  exit: boolean;
  exitOpen: boolean;
  checkpoint: boolean;
  ping: PingKind | null;
  pingFading: boolean;
  shiftSoon: boolean;
}

const key = (x: number, y: number) => y * 10_000 + x;

function buildCells(view: View): CellInfo[] {
  const out: CellInfo[] = [];
  const crystals = new Set<number>();
  const sentinels = new Set<number>();
  const pings = new Map<number, BlindAndGuide.BGPing>();
  const shifting = new Map<number, boolean>();
  let exit: BlindAndGuide.BGPoint | null;
  let checkpoint: BlindAndGuide.BGPoint | null = null;
  let shiftSoon = false;
  if (view.role === "guide") {
    view.crystals.forEach((c) => crystals.add(key(c.x, c.y)));
    view.sentinels.forEach((s) => sentinels.add(key(s.x, s.y)));
    view.shifting.forEach((s) => shifting.set(key(s.x, s.y), s.open));
    exit = view.exit;
    checkpoint = view.checkpoint;
    shiftSoon = view.clock >= 0 && view.nextShiftAt - view.clock <= 1500;
  } else {
    view.visibleCrystals.forEach((c) => crystals.add(key(c.x, c.y)));
    view.visibleSentinels.forEach((s) => sentinels.add(key(s.x, s.y)));
    exit = view.visibleExit;
  }
  view.pings.forEach((p) => pings.set(key(p.x, p.y), p));
  for (let y = 0; y < view.h; y++)
    for (let x = 0; x < view.w; x++) {
      const k = key(x, y);
      const raw = view.cells[y * view.w + x];
      const sh = shifting.get(k);
      const terrain: Terrain = sh !== undefined ? (sh ? "shift-open" : "shift-closed") : raw === null ? "fog" : raw === 1 ? "wall" : "floor";
      const ping = pings.get(k);
      out.push({
        terrain,
        walker: view.walker.x === x && view.walker.y === y,
        crystal: crystals.has(k),
        sentinel: sentinels.has(k),
        exit: !!exit && exit.x === x && exit.y === y,
        exitOpen: view.exitOpen,
        checkpoint: !!checkpoint && checkpoint.x === x && checkpoint.y === y,
        ping: ping?.kind ?? null,
        pingFading: !!ping && ping.expiresAt - Math.max(0, view.clock) < 2000,
        shiftSoon: sh !== undefined && shiftSoon,
      });
    }
  return out;
}

const TERRAIN_CLASS: Record<Terrain, string> = {
  fog: "bg-[#07061a]",
  floor: "bg-panel-2",
  wall: "bg-[#3a3480] shadow-[inset_0_-3px_0_rgb(0_0_0/.35)]",
  "shift-open": "bg-panel-2 outline-2 -outline-offset-4 outline-dashed outline-tide/60",
  "shift-closed": "bg-[repeating-linear-gradient(45deg,rgb(76_194_255/.45)_0_4px,rgb(58_52_128)_4px_9px)]",
};

function describeCell(c: CellInfo, x: number, y: number) {
  const parts = [`Case ${x + 1}, ${y + 1}`];
  parts.push(
    c.terrain === "wall"
      ? "mur"
      : c.terrain === "shift-closed"
        ? "mur mouvant fermé"
        : c.terrain === "shift-open"
          ? "mur mouvant ouvert"
          : c.terrain === "fog"
            ? "inconnue"
            : "sol",
  );
  if (c.walker) parts.push("Explorateur");
  if (c.crystal) parts.push("cristal");
  if (c.sentinel) parts.push("sentinelle");
  if (c.exit) parts.push(c.exitOpen ? "sortie ouverte" : "sortie fermée");
  if (c.checkpoint) parts.push("point de contrôle");
  if (c.ping) parts.push(`repère ${PING_META[c.ping].label}`);
  return parts.join(", ");
}

/** Visual content of a cell (shared by walker and guide grids). */
const CellContent = memo(function CellContent(c: CellInfo) {
  return (
    <>
      {c.checkpoint && !c.walker && (
        <span className="absolute top-0.5 left-1 text-[min(2.6vw,12px)] leading-none text-ok" aria-hidden>
          ⚑
        </span>
      )}
      {c.ping && (
        <span
          className={clsx(
            "absolute inset-[8%] grid place-items-center rounded-md ring-2",
            PING_META[c.ping].ring,
            PING_META[c.ping].bg,
            c.pingFading ? "opacity-50" : "animate-pulse",
          )}
          aria-hidden
        >
          {!c.walker && !c.crystal && !c.sentinel && !c.exit && <span className="text-[min(3.6vw,18px)] leading-none">{PING_META[c.ping].glyph}</span>}
        </span>
      )}
      {c.exit && (
        <span className={clsx("relative text-[min(4vw,22px)] leading-none", !c.exitOpen && "opacity-45 grayscale")} aria-hidden>
          🚪
        </span>
      )}
      {c.crystal && (
        <span className="relative text-[min(3.8vw,20px)] leading-none" aria-hidden>
          💎
        </span>
      )}
      {c.sentinel && (
        <span className="relative grid h-[80%] w-[80%] place-items-center rounded-full bg-danger/30 text-[min(3.8vw,20px)] leading-none ring-1 ring-danger" aria-hidden>
          👁
        </span>
      )}
      {c.walker && (
        <span
          className="absolute inset-[14%] rounded-full border-2 border-white bg-tide shadow-[0_0_0_2px_var(--color-abyss),0_0_16px_var(--color-tide)]"
          aria-hidden
        />
      )}
    </>
  );
});

export default function BlindGuideBoard(props: BoardProps<View>) {
  const { view, actionError, clearActionError, events, paused } = props;
  const isPaused = paused || view.paused;
  const isWalker = view.role === "walker";

  const toasts = useEventToasts(events, (e) => describeEvent(e, isWalker));

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3">
      <Hud view={view} />
      <p className="text-sm text-muted">
        {isWalker
          ? "Tu ne vois que ce qui t'entoure. Écoute ton Guide."
          : "Tu vois tout, mais tu ne peux pas bouger. Guide ton partenaire par le chat ou les repères."}
      </p>
      <ActionError message={actionError} onClose={clearActionError} />
      {view.role === "walker" ? (
        <WalkerBoard {...props} view={view} isPaused={isPaused} toasts={toasts} />
      ) : (
        <GuideBoard {...props} view={view} isPaused={isPaused} toasts={toasts} />
      )}
    </div>
  );
}

function Hud({ view }: { view: View }) {
  const maxLives = Math.max(3, view.lives);
  const remaining = view.durationMs - Math.max(0, view.clock);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel/70 px-3 py-2">
      <Chip tone="tide">{view.role === "walker" ? "Explorateur" : "Guide"}</Chip>
      <div className="flex items-center gap-1.5" aria-label={`Vies : ${view.lives} sur ${maxLives}`} role="img">
        <span className="text-xs text-faint">Vies</span>
        {Array.from({ length: maxLives }, (_, i) => (
          <span key={i} className={clsx("text-base leading-none", i < view.lives ? "text-tide" : "text-line")} aria-hidden>
            ◆
          </span>
        ))}
      </div>
      <div className="flex items-center gap-1.5" aria-label={`Cristaux : ${view.crystalsCollected} sur ${view.crystalsTotal}`}>
        <span aria-hidden>💎</span>
        <span className="font-display text-sm tabular-nums">
          {view.crystalsCollected}/{view.crystalsTotal}
        </span>
      </div>
      <Chip tone={view.exitOpen ? "ok" : "default"}>{view.exitOpen ? "Sortie ouverte" : "Sortie fermée"}</Chip>
      <span
        className={clsx("ml-auto font-display text-lg tabular-nums", remaining <= 20_000 && view.clock >= 0 ? "text-danger" : "text-ink")}
        aria-label={`Temps restant ${clockText(remaining)}`}
      >
        {clockText(remaining)}
      </span>
    </div>
  );
}

type SubProps<V> = BoardProps<View> & { view: V; isPaused: boolean; toasts: ReturnType<typeof useEventToasts> };

function GridFrame({
  view,
  isPaused,
  toasts,
  children,
  label,
  className,
  ...rest
}: {
  view: View;
  isPaused: boolean;
  toasts: ReturnType<typeof useEventToasts>;
  children: ReactNode;
  label: string;
  className?: string;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="relative w-full">
      <div
        {...rest}
        aria-label={label}
        className={clsx("relative grid w-full gap-px overflow-hidden rounded-2xl border border-line bg-abyss p-px select-none", className)}
        style={{ gridTemplateColumns: `repeat(${view.w}, minmax(0, 1fr))`, aspectRatio: `${view.w} / ${view.h}` }}
      >
        {children}
        <Toasts toasts={toasts} />
      </div>
      <BoardOverlays clock={view.clock} paused={isPaused} />
    </div>
  );
}

function WalkerBoard({ view, sendAction, isPaused, toasts }: SubProps<WalkerView>) {
  const cells = useMemo(() => buildCells(view), [view]);
  const canMove = !isPaused && !view.finished && view.clock >= 0;
  const lastMove = useRef(0);
  const move = useCallback(
    (dir: Dir, repeat = false) => {
      const now = Date.now();
      if (repeat && now - lastMove.current < MOVE_THROTTLE_MS) return;
      lastMove.current = now;
      sendAction({ type: "move", dir } satisfies BlindAndGuide.BGAction).catch(() => {});
    },
    [sendAction],
  );
  useDirectionKeys(move, canMove);
  const swipe = useSwipe((d) => move(d), canMove);

  return (
    <>
      <GridFrame
        view={view}
        isPaused={isPaused}
        toasts={toasts}
        role="img"
        label={`Labyrinthe vu par l'Explorateur. ${view.pings.length} repère(s) du Guide.`}
        className="touch-none"
        {...swipe}
      >
        {cells.map((c, i) => (
          <div key={i} className={clsx("relative grid place-items-center", TERRAIN_CLASS[c.terrain], c.terrain === "fog" && c.ping && "bg-[#0d0b2e]")}>
            <CellContent {...c} />
          </div>
        ))}
      </GridFrame>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-[15rem] flex-col gap-1.5 text-sm text-muted">
          <span>Flèches, ZQSD ou WASD. Sur mobile : glisse sur le plateau ou utilise le pad.</span>
          <PingLegend />
        </div>
        <DPad onDir={(d) => move(d)} disabled={!canMove} label="Déplacer l'Explorateur" />
      </div>
    </>
  );
}

function GuideBoard({ view, sendAction, isPaused, toasts }: SubProps<GuideView>) {
  const cells = useMemo(() => buildCells(view), [view]);
  const [kind, setKind] = useState<PingKind>("go");
  const [cursor, setCursor] = useState(() => view.walker.y * view.w + view.walker.x);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const canPing = !isPaused && !view.finished;

  const ping = (i: number) => {
    if (!canPing) return;
    const x = i % view.w;
    const y = Math.floor(i / view.w);
    sendAction({ type: "ping", x, y, kind } satisfies BlindAndGuide.BGAction).catch(() => {});
  };

  // Roving focus: arrow keys move between cells, Enter/Space places a ping.
  const onGridKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const d: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const delta = d[e.key];
    if (!delta) return;
    e.preventDefault();
    const x = Math.min(view.w - 1, Math.max(0, (cursor % view.w) + delta[0]));
    const y = Math.min(view.h - 1, Math.max(0, Math.floor(cursor / view.w) + delta[1]));
    const next = y * view.w + x;
    setCursor(next);
    refs.current[next]?.focus();
  };

  const toShift = view.nextShiftAt - Math.max(0, view.clock);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Type de repère" className="inline-flex rounded-full border border-line bg-panel-2 p-1">
          {(Object.keys(PING_META) as PingKind[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={clsx(
                "flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors",
                kind === k ? "bg-ink text-abyss" : "text-muted hover:text-ink",
              )}
            >
              <span aria-hidden>{PING_META[k].glyph}</span>
              {PING_META[k].label}
            </button>
          ))}
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="h-10"
          disabled={!canPing || view.pings.length === 0}
          onClick={() => sendAction({ type: "clearPings" } satisfies BlindAndGuide.BGAction).catch(() => {})}
        >
          Effacer les repères
        </Button>
      </div>

      <GridFrame view={view} isPaused={isPaused} toasts={toasts} role="grid" label="Carte complète. Touche une case pour placer un repère." onKeyDown={onGridKey}>
        {Array.from({ length: view.h }, (_, y) => (
          <div key={y} role="row" className="contents">
            {cells.slice(y * view.w, (y + 1) * view.w).map((c, x) => {
              const i = y * view.w + x;
              return (
                <button
                  key={i}
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  type="button"
                  role="gridcell"
                  tabIndex={i === cursor ? 0 : -1}
                  aria-label={describeCell(c, x, y)}
                  aria-disabled={!canPing}
                  onFocus={() => setCursor(i)}
                  onClick={() => ping(i)}
                  className={clsx(
                    "relative grid place-items-center rounded-none focus-visible:z-10 focus-visible:outline-offset-0",
                    TERRAIN_CLASS[c.terrain],
                    c.shiftSoon && "animate-pulse",
                    canPing ? "hover:brightness-125" : "cursor-default",
                  )}
                >
                  <CellContent {...c} />
                </button>
              );
            })}
          </div>
        ))}
      </GridFrame>

      <div className="flex flex-col gap-1.5 text-sm text-muted">
        <p className="flex flex-wrap items-center gap-x-2">
          <span className="inline-block h-3.5 w-3.5 rounded-sm bg-[repeating-linear-gradient(45deg,rgb(76_194_255/.6)_0_3px,rgb(58_52_128)_3px_6px)]" aria-hidden />
          Murs mouvants
          {view.clock >= 0 && toShift > 0 && (
            <span className={clsx(toShift <= 1500 ? "font-semibold text-tide" : "text-faint")}>· bascule dans {Math.ceil(toShift / 1000)} s</span>
          )}
        </p>
        <p>
          <span aria-hidden>👁</span> Sentinelles · <span aria-hidden>💎</span> Cristaux · <span aria-hidden>🚪</span> Sortie ·{" "}
          <span className="text-ok" aria-hidden>
            ⚑
          </span>{" "}
          Point de contrôle
        </p>
        <p className="text-faint">Les repères s&apos;effacent au bout de quelques secondes. Les plus anciens disparaissent quand tu en poses trop.</p>
      </div>
    </>
  );
}

function PingLegend() {
  return (
    <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs">
      {(Object.keys(PING_META) as PingKind[]).map((k) => (
        <span key={k} className="inline-flex items-center gap-1">
          <span className={clsx("grid h-4 w-4 place-items-center rounded ring-1 text-[10px]", PING_META[k].ring, PING_META[k].bg)} aria-hidden>
            {PING_META[k].glyph}
          </span>
          {PING_META[k].label}
        </span>
      ))}
    </span>
  );
}

function describeEvent(e: GameEvent, isWalker: boolean) {
  const p = e.payload ?? {};
  switch (e.type) {
    case "hit":
      return { text: "👁 Sentinelle ! Retour au point de contrôle", tone: "danger" as const };
    case "crystal":
      return { text: `💎 Cristal ${String(p.collected ?? "")}/${String(p.total ?? "")}`, tone: "gold" as const };
    case "exitOpen":
      return { text: "🚪 La sortie est ouverte !", tone: "ok" as const };
    case "shift":
      return { text: "Les murs mouvants ont bougé", tone: "tide" as const };
    case "ping":
      if (isWalker && typeof p.kind === "string" && p.kind in PING_META) {
        const m = PING_META[p.kind as PingKind];
        return { text: `${m.glyph} Repère du Guide : ${m.label}`, tone: "tide" as const };
      }
      return null;
    default:
      return null;
  }
}
