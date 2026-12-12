"use client";
import clsx from "clsx";
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

export type Dir = "up" | "down" | "left" | "right";

const KEY_TO_DIR: Record<string, Dir> = {
  arrowup: "up",
  z: "up",
  w: "up",
  arrowdown: "down",
  s: "down",
  arrowleft: "left",
  q: "left",
  a: "left",
  arrowright: "right",
  d: "right",
};

const LABELS: Record<Dir, string> = { up: "Haut", down: "Bas", left: "Gauche", right: "Droite" };
const ROTATION: Record<Dir, number> = { up: 0, right: 90, down: 180, left: 270 };

function isTypingTarget(t: EventTarget | null) {
  if (!(t instanceof HTMLElement)) return false;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable;
}

/**
 * Global keyboard controls: arrows, ZQSD (AZERTY) and WASD (QWERTY).
 * Ignores keys typed in a text field (chat). Prevents page scroll on arrows while enabled.
 * `onDir` receives the key-repeat flag so callers can decide how to treat held keys.
 */
export function useDirectionKeys(onDir: (dir: Dir, repeat: boolean) => void, enabled: boolean) {
  const cb = useRef(onDir);
  useEffect(() => {
    cb.current = onDir;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const dir = KEY_TO_DIR[e.key.toLowerCase()];
      if (!dir) return;
      // Arrow keys would otherwise scroll the page; letter keys are claimed too while playing.
      e.preventDefault();
      cb.current(dir, e.repeat);
    };
    window.addEventListener("keydown", onKey, { passive: false });
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/** Swipe detection with pointer events. Spread the returned handlers on the element (which should have `touch-action: none`). */
export function useSwipe(onDir: (dir: Dir) => void, enabled: boolean, threshold = 24) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || e.pointerType === "mouse") return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const finish = (e: ReactPointerEvent<HTMLElement>) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    start.current = null;
    onDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    finish(e);
    start.current = null;
  };
  // Trigger mid-gesture once the threshold is crossed, so swipes feel immediate.
  const onPointerMove = finish;
  const onPointerCancel = () => {
    start.current = null;
  };
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}

/** On-screen directional pad for touch screens (buttons ≥ 56px). */
export function DPad({
  onDir,
  disabled,
  active,
  className,
  label = "Pad directionnel",
}: {
  onDir: (dir: Dir) => void;
  disabled?: boolean;
  /** Highlights the current direction, if any. */
  active?: Dir | null;
  className?: string;
  label?: string;
}) {
  const btn = (dir: Dir, area: string) => (
    <button
      type="button"
      aria-label={LABELS[dir]}
      aria-pressed={active === dir}
      disabled={disabled}
      style={{ gridArea: area }}
      // pointerdown is faster than click on touch screens; keyboard activation (detail === 0) still goes through onClick.
      onPointerDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        onDir(dir);
      }}
      onClick={(e) => {
        if (e.detail === 0) onDir(dir);
      }}
      className={clsx(
        "press grid h-16 w-16 touch-none select-none place-items-center rounded-[1.35rem] text-xl text-white transition-colors disabled:opacity-40",
        active === dir ? "bg-ion" : "bg-ink active:bg-ion",
      )}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${ROTATION[dir]}deg)` }} aria-hidden>
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  );
  return (
    <div
      role="group"
      aria-label={label}
      className={clsx("grid w-fit gap-1.5", className)}
      style={{ gridTemplateAreas: '". up ." "left . right" ". down ."' }}
    >
      {btn("up", "up")}
      {btn("left", "left")}
      {btn("right", "right")}
      {btn("down", "down")}
    </div>
  );
}
