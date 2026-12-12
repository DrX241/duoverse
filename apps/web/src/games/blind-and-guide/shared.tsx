"use client";
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import type { GameEvent } from "@duoverse/engine";

/** Big "3, 2, 1" overlay while the game clock is negative, and the pause overlay. Place inside a `relative` container. */
export function BoardOverlays({ clock, paused }: { clock: number; paused: boolean }) {
  if (paused) {
    return (
      <div role="status" className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-abyss/80 p-4 text-center backdrop-blur-sm">
        <div className="flex flex-col items-center gap-2">
          <span className="text-2xl" aria-hidden>
            ⏸
          </span>
          <p className="font-semibold">En pause — en attente de reconnexion</p>
        </div>
      </div>
    );
  }
  if (clock < 0) {
    const n = Math.max(1, Math.ceil(-clock / 1000));
    return (
      <div role="status" aria-live="assertive" className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl bg-abyss/55">
        <span key={n} className="font-display text-7xl font-bold text-ink drop-shadow-[0_0_30px_rgb(76_194_255/.6)] sm:text-8xl">
          {n}
        </span>
        <span className="sr-only">Départ dans {n}</span>
      </div>
    );
  }
  return null;
}

export function ActionError({ message, onClose }: { message: string | null; onClose: () => void }) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => closeRef.current(), 4000);
    return () => clearTimeout(t);
  }, [message]);
  if (!message) return null;
  return (
    <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-1.5 text-sm text-[#ffb3c0]">
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Fermer le message" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg hover:bg-danger/20">
        ×
      </button>
    </div>
  );
}

export interface Toast {
  id: number;
  text: string;
  tone: "ion" | "ember" | "tide" | "gold" | "ok" | "danger";
}

/**
 * Turns each new batch of game events into short-lived banners.
 * A batch is considered new when the `events` array reference changes.
 */
export function useEventToasts(events: GameEvent[], describe: (e: GameEvent) => Omit<Toast, "id"> | null, ttl = 2600) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const describeRef = useRef(describe);
  useEffect(() => {
    describeRef.current = describe;
  });
  useEffect(() => {
    if (!events || events.length === 0) return;
    const fresh: Toast[] = [];
    for (const e of events) {
      const d = describeRef.current(e);
      if (d) fresh.push({ ...d, id: ++seq.current });
    }
    if (fresh.length === 0) return;
    setToasts((prev) => [...prev, ...fresh].slice(-3));
    const ids = new Set(fresh.map((f) => f.id));
    // Not cleared when the next batch arrives, so every banner disappears on its own.
    timers.current.push(setTimeout(() => setToasts((prev) => prev.filter((x) => !ids.has(x.id))), ttl));
  }, [events, ttl]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);
  return toasts;
}

const TOAST_TONES: Record<Toast["tone"], string> = {
  ion: "border-ion/50 bg-ion/20",
  ember: "border-ember/50 bg-ember/20",
  tide: "border-tide/50 bg-tide/20",
  gold: "border-gold/50 bg-gold/15",
  ok: "border-ok/50 bg-ok/15",
  danger: "border-danger/50 bg-danger/15",
};

/** Banner stack, placed at the top of a `relative` container. */
export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-x-2 top-2 z-10 flex flex-col items-center gap-1.5">
      {toasts.map((t) => (
        <div key={t.id} className={clsx("max-w-full rounded-full border px-3 py-1 text-center text-sm font-semibold text-ink backdrop-blur-md", TOAST_TONES[t.tone])}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
