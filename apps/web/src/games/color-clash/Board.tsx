"use client";
import clsx from "clsx";
import { memo, useCallback, useEffect, useRef, type CSSProperties } from "react";
import type { ColorClash, GameEvent } from "@duoverse/engine";
import { Progress } from "@/components/ui";
import { SEAT_COLORS, clockText } from "@/lib/format";
import type { BoardProps } from "../types";
import { DPad, useDirectionKeys, useSwipe, type Dir } from "../blind-and-guide/DPad";
import { ActionError, BoardOverlays, Toasts, useEventToasts } from "../blind-and-guide/shared";

type View = ColorClash.CCView;

const WILDCARDS: Record<ColorClash.WildcardKind, { name: string; text: string }> = {
  turbo: { name: "Turbo", text: "Vitesse ×2" },
  mirror: { name: "Miroir", text: "Commandes inversées" },
  "swap-sides": { name: "Échange", text: "Positions échangées" },
};

const CELL_TINT = ["bg-ion/55", "bg-ember/55"] as const;

/** One grid cell. Memoized: only re-renders when its owner changes. */
const Cell = memo(function Cell({ owner }: { owner: number }) {
  return <div className={clsx("transition-colors duration-150", owner >= 0 ? CELL_TINT[owner] ?? "bg-abyss-2" : "bg-abyss-2")} />;
});

const CellLayer = memo(function CellLayer({ cells, w }: { cells: number[]; w: number }) {
  return (
    <div className="absolute inset-0 grid gap-px" style={{ gridTemplateColumns: `repeat(${w}, minmax(0, 1fr))` }} aria-hidden>
      {cells.map((owner, i) => (
        <Cell key={i} owner={owner} />
      ))}
    </div>
  );
});

export default function ColorClashBoard(props: BoardProps<View>) {
  const { view, members, sendAction, actionError, clearActionError, events, paused } = props;
  const me = view.me;
  const isPaused = paused || view.paused;
  const nameOf = (seat: number) =>
    members.find((m) => m.seat === seat)?.displayName ?? view.players.find((p) => p.seat === seat)?.name ?? `Joueur ${seat + 1}`;

  const myPlayer = view.players.find((p) => p.seat === me) ?? null;
  const canPlay = me >= 0 && !isPaused && !view.finished;

  // Direction sending: skip key repeats and directions the server already has (or that we just sent).
  const myDir: Dir | null = myPlayer?.dir ?? null;
  const myDirRef = useRef<Dir | null>(myDir);
  useEffect(() => {
    myDirRef.current = myDir;
  }, [myDir]);
  const lastSent = useRef<{ dir: Dir; at: number } | null>(null);
  const go = useCallback(
    (dir: Dir) => {
      const now = Date.now();
      if (dir === myDirRef.current && (!lastSent.current || lastSent.current.dir === dir)) return;
      if (lastSent.current && lastSent.current.dir === dir && now - lastSent.current.at < 300) return;
      lastSent.current = { dir, at: now };
      sendAction({ type: "dir", dir } satisfies ColorClash.CCAction).catch(() => {});
    },
    [sendAction],
  );
  useDirectionKeys((dir, repeat) => {
    if (!repeat) go(dir);
  }, canPlay);
  const swipe = useSwipe(go, canPlay);

  const toasts = useEventToasts(events, (e: GameEvent) => describeEvent(e, me, nameOf));

  // Timer & wildcard.
  const clock = view.clock;
  const remaining = view.durationMs - Math.max(0, clock);
  const wc = view.wildcard;
  const wcInfo = wc.kind ? WILDCARDS[wc.kind] : null;

  const total = view.w * view.h;
  const seats = [0, 1];

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3">
      {/* HUD */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {seats.map((seat, k) => (
          <ScoreCard
            key={seat}
            seat={seat}
            name={nameOf(seat)}
            score={view.scores[seat] ?? 0}
            total={total}
            isMe={seat === me}
            align={k === 0 ? "left" : "right"}
            style={{ order: k === 0 ? 0 : 2 }}
          />
        ))}
        <div className="order-1 flex flex-col items-center px-1">
          <span className="text-[11px] text-faint">Temps</span>
          <span
            className={clsx("font-display text-xl tabular-nums sm:text-2xl", remaining <= 10_000 && clock >= 0 ? "text-danger" : "text-ink")}
            aria-label={`Temps restant ${clockText(remaining)}`}
          >
            {clockText(remaining)}
          </span>
        </div>
      </div>

      <div
        className={clsx(
          "flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border px-3 py-1.5 text-sm",
          wc.active ? "border-gold/50 bg-gold/10" : "border-line bg-panel/60",
        )}
      >
        <span aria-hidden>🃏</span>
        {!wc.announced || !wcInfo ? (
          <span className="text-muted">
            Wildcard à mi-temps
            {clock >= 0 && wc.at > clock && <span className="text-faint"> · dans {clockText(wc.at - clock)}</span>}
          </span>
        ) : wc.active ? (
          <>
            <span className="font-semibold text-gold">Wildcard : {wcInfo.name}</span>
            <span className="text-ink">— {wcInfo.text}</span>
            {wc.until > clock && <span className="text-faint">· encore {clockText(wc.until - clock)}</span>}
          </>
        ) : (
          <span className="text-muted">Wildcard terminé ({wcInfo.name})</span>
        )}
      </div>

      <ActionError message={actionError} onClose={clearActionError} />

      {/* Board */}
      <div className="relative w-full">
        <div
          {...swipe}
          role="img"
          aria-label={`Plateau de ${view.w} sur ${view.h} cases. ${nameOf(0)} : ${view.scores[0] ?? 0} cases, ${nameOf(1)} : ${view.scores[1] ?? 0} cases.`}
          className="relative w-full touch-none select-none overflow-hidden rounded-2xl border border-line bg-line/60"
          style={{ aspectRatio: `${view.w} / ${view.h}` }}
        >
          <CellLayer cells={view.cells} w={view.w} />

          {view.powers.map((pw) => (
            <div
              key={pw.id}
              className="absolute grid place-items-center"
              style={{ left: `${(pw.x / view.w) * 100}%`, top: `${(pw.y / view.h) * 100}%`, width: `${100 / view.w}%`, height: `${100 / view.h}%` }}
              aria-hidden
            >
              <span className="animate-pulse text-[min(4.5vw,26px)] leading-none">{pw.kind === "bomb" ? "💣" : "❄️"}</span>
            </div>
          ))}

          {view.players.map((p) => {
            const frozen = p.frozenUntil > clock;
            const isMe = p.seat === me;
            return (
              <div
                key={p.id}
                className="absolute grid place-items-center transition-[left,top] duration-150 ease-linear"
                style={{ left: `${(p.x / view.w) * 100}%`, top: `${(p.y / view.h) * 100}%`, width: `${100 / view.w}%`, height: `${100 / view.h}%` }}
                aria-hidden
              >
                <span
                  className={clsx("relative grid h-[82%] w-[82%] place-items-center rounded-full border-2", frozen ? "border-tide" : "border-white/90")}
                  style={{
                    background: frozen ? "linear-gradient(135deg,#bfe9ff,#4cc2ff)" : SEAT_COLORS[p.seat] ?? "#fff",
                    boxShadow: isMe
                      ? `0 0 0 2px var(--color-abyss), 0 0 0 4px #fff, 0 0 18px ${SEAT_COLORS[p.seat] ?? "#fff"}`
                      : `0 0 14px ${SEAT_COLORS[p.seat] ?? "#fff"}`,
                  }}
                >
                  {frozen && <span className="text-[min(3.5vw,18px)] leading-none">❄</span>}
                </span>
                {isMe && (
                  <span className={clsx("absolute left-1/2", p.y === 0 ? "-bottom-[55%]" : "-top-[55%]")} style={{ transform: "translateX(-50%)" }}>
                    <span className="block rounded-full bg-ink px-1.5 text-[10px] leading-4 font-bold text-abyss">Toi</span>
                  </span>
                )}
              </div>
            );
          })}

          <Toasts toasts={toasts} />
        </div>
        <BoardOverlays clock={clock} paused={isPaused} />
      </div>

      {/* Controls */}
      {me >= 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[14rem] text-sm text-muted">
            Flèches, ZQSD ou WASD. Sur mobile : glisse sur le plateau ou utilise le pad.
            {myPlayer && myPlayer.frozenUntil > clock && <span className="mt-1 block font-semibold text-tide">❄ Tu es gelé !</span>}
          </p>
          <DPad onDir={go} disabled={!canPlay} active={myDir} label="Diriger ton pinceau" />
        </div>
      ) : (
        <p className="text-center text-sm text-muted">Tu regardes la partie.</p>
      )}
    </div>
  );
}

function ScoreCard({
  seat,
  name,
  score,
  total,
  isMe,
  align,
  style,
}: {
  seat: number;
  name: string;
  score: number;
  total: number;
  isMe: boolean;
  align: "left" | "right";
  style?: CSSProperties;
}) {
  const color = SEAT_COLORS[seat] ?? "#fff";
  return (
    <div
      style={style}
      className={clsx("min-w-0 rounded-xl border bg-panel/70 px-2.5 py-1.5", seat === 0 ? "border-ion/40" : "border-ember/40", align === "right" && "text-right")}
    >
      <div className={clsx("flex items-center gap-1.5", align === "right" && "flex-row-reverse")}>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        <span className="truncate text-xs font-semibold sm:text-sm">
          {name}
          {isMe && <span className="font-normal text-muted"> (toi)</span>}
        </span>
      </div>
      <div className="font-display text-xl tabular-nums sm:text-2xl" style={{ color }} aria-label={`${name} : ${score} cases`}>
        {score}
      </div>
      <Progress value={score} max={total} color={color} label={`Territoire de ${name}`} />
    </div>
  );
}

function describeEvent(e: GameEvent, me: number, nameOf: (seat: number) => string) {
  const p = e.payload ?? {};
  if (e.type === "power") {
    const seat = typeof p.seat === "number" ? p.seat : -1;
    const tone = seat === 0 ? ("ion" as const) : ("ember" as const);
    if (p.kind === "bomb") {
      return { text: seat === me ? "💣 Bombe de peinture !" : `💣 ${nameOf(seat)} a lancé une bombe de peinture`, tone };
    }
    if (p.kind === "freeze") {
      if (seat === me) return { text: "❄️ Ton adversaire est gelé", tone };
      if (me >= 0) return { text: "❄️ Tu es gelé !", tone: "tide" as const };
      return { text: `❄️ ${nameOf(seat)} a gelé son adversaire`, tone };
    }
  }
  if (e.type === "wildcard" && typeof p.kind === "string" && p.kind in WILDCARDS) {
    const w = WILDCARDS[p.kind as ColorClash.WildcardKind];
    return { text: `🃏 Wildcard : ${w.name} — ${w.text}`, tone: "gold" as const };
  }
  return null;
}
