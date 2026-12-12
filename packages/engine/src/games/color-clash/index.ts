import { z } from "zod";
import { createRng } from "../../sdk/rng";
import { clone } from "../../sdk/util";
import type { ActionContext, GameDefinition, GameEvent, Outcome, PlayerId, SetupContext } from "../../sdk/types";

/**
 * CHOC DES COULEURS — Duo Arena. Realtime, versus, ~2 minutes.
 * Each player drives a painter on a grid: every cell entered takes your color.
 * Power-ups (bomb, freeze) spawn on a seeded schedule; at half-time a Joker
 * changes a rule for everyone. Most cells at the end wins.
 */

export const COLOR_CLASH_ID = "color-clash";

export type Dir = "up" | "down" | "left" | "right";
export type PowerKind = "bomb" | "freeze";
export type WildcardKind = "turbo" | "mirror" | "swap-sides";
const JOKER_LABELS: Record<WildcardKind, string> = { turbo: "Turbo", mirror: "Miroir", "swap-sides": "Échange" };

export interface CCPlayer {
  id: PlayerId;
  seat: number;
  name: string;
  x: number;
  y: number;
  dir: Dir | null;
  frozenUntil: number; // game clock ms
  painted: number; // cells painted (stat)
  bombs: number; // bombs picked (stat)
}

export interface CCPower {
  id: number;
  kind: PowerKind;
  x: number;
  y: number;
}

export interface CCState {
  w: number;
  h: number;
  /** -1 = neutral, otherwise seat index. Row-major. */
  cells: number[];
  players: CCPlayer[];
  powers: CCPower[];
  nextPowerAt: number;
  nextPowerId: number;
  /** Game clock (ms of play, excluding countdown and pauses). */
  clock: number;
  durationMs: number;
  countdownMs: number;
  /** Wall time of last tick, used to advance the clock. */
  lastTickAt: number;
  paused: boolean;
  wildcard: { kind: WildcardKind; at: number; until: number; triggered: boolean };
  rng: number;
  finished: boolean;
  forfeitedBy?: PlayerId;
  log: string[];
}

export interface CCConfig {
  durationSec: number;
}

export type CCAction = { type: "dir"; dir: Dir | "stop" };

export interface CCView {
  me: number;
  w: number;
  h: number;
  cells: number[];
  players: Omit<CCPlayer, "painted" | "bombs">[];
  powers: CCPower[];
  clock: number;
  durationMs: number;
  countdownMs: number;
  paused: boolean;
  wildcard: { kind: WildcardKind | null; active: boolean; announced: boolean; at: number; until: number };
  scores: number[];
  finished: boolean;
}

const W = 14;
const H = 10;
const TICK_MS = 140;
const POWER_INTERVAL = 7000;
const FREEZE_MS = 1600;
const WILDCARD_MS = 9000;
const MAX_POWERS = 2;
const DELTA: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const MIRROR: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

const idx = (s: Pick<CCState, "w">, x: number, y: number) => y * s.w + x;

export function ccScores(s: Pick<CCState, "cells">): number[] {
  const scores = [0, 0];
  for (const c of s.cells) if (c >= 0) scores[c]++;
  return scores;
}

function wildcardActive(s: CCState) {
  return s.wildcard.triggered && s.clock < s.wildcard.until;
}

function paint(s: CCState, p: CCPlayer, x: number, y: number) {
  const i = idx(s, x, y);
  if (s.cells[i] !== p.seat) {
    s.cells[i] = p.seat;
    p.painted++;
  }
}

function spawnPower(s: CCState) {
  const rng = createRng(s.rng);
  const free: [number, number][] = [];
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      if (s.players.some((p) => p.x === x && p.y === y)) continue;
      if (s.powers.some((p) => p.x === x && p.y === y)) continue;
      free.push([x, y]);
    }
  if (free.length > 0 && s.powers.length < MAX_POWERS) {
    const [x, y] = rng.pick(free);
    s.powers.push({ id: s.nextPowerId++, kind: rng.next() < 0.6 ? "bomb" : "freeze", x, y });
  }
  s.rng = rng.state;
}

function step(s: CCState, p: CCPlayer, events: GameEvent[]) {
  if (!p.dir || p.frozenUntil > s.clock) return;
  const dir = wildcardActive(s) && s.wildcard.kind === "mirror" ? MIRROR[p.dir] : p.dir;
  const [dx, dy] = DELTA[dir];
  const nx = p.x + dx;
  const ny = p.y + dy;
  if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) return; // wall: stay
  if (s.players.some((o) => o !== p && o.x === nx && o.y === ny)) return; // blocked by opponent
  p.x = nx;
  p.y = ny;
  paint(s, p, nx, ny);
  const pi = s.powers.findIndex((pw) => pw.x === nx && pw.y === ny);
  if (pi >= 0) {
    const pw = s.powers[pi];
    s.powers.splice(pi, 1);
    if (pw.kind === "bomb") {
      p.bombs++;
      for (let yy = ny - 1; yy <= ny + 1; yy++)
        for (let xx = nx - 1; xx <= nx + 1; xx++)
          if (xx >= 0 && yy >= 0 && xx < s.w && yy < s.h) paint(s, p, xx, yy);
      events.push({ type: "power", payload: { kind: "bomb", seat: p.seat, x: nx, y: ny } });
    } else {
      for (const o of s.players) if (o !== p) o.frozenUntil = s.clock + FREEZE_MS;
      events.push({ type: "power", payload: { kind: "freeze", seat: p.seat } });
    }
  }
}

function finishIfOver(s: CCState) {
  if (s.clock >= s.durationMs) s.finished = true;
}

export const colorClash: GameDefinition<CCState, CCAction, CCConfig, CCView> = {
  manifest: {
    id: COLOR_CLASH_ID,
    version: "1.0.0",
    universe: "duo-arena",
    name: "Choc des couleurs",
    tagline: "Chaque case traversée prend ta couleur. Le plus de cases gagne.",
    description:
      "Un duel de vitesse et de placement : chaque case que tu traverses prend ta couleur. Ramasse des bombes de peinture, gèle ton adversaire et survis au Joker de mi-temps.",
    rules: [
      "Dirige ton pinceau avec les flèches, ZQSD/WASD ou le pad tactile. Il avance tout seul dans la dernière direction choisie.",
      "Chaque case traversée prend ta couleur, même si elle appartenait à ton adversaire.",
      "Tu ne peux pas traverser la case occupée par l'autre joueur.",
      "Bombe : peint un carré 3×3 autour de toi. Gel : ton adversaire est immobilisé 1,6 s.",
      "À mi-temps, une carte Joker modifie une règle : Turbo (vitesse ×2), Miroir (commandes inversées) ou Échange (vous échangez vos positions).",
      "À la fin du chrono, le joueur qui possède le plus de cases gagne.",
    ],
    durationMinutes: [2, 3],
    difficulty: 1,
    players: { min: 2, max: 2 },
    relation: "versus",
    timing: "realtime",
    modes: ["duo-realtime"],
    categories: ["competition", "arcade", "quick"],
    roles: [],
    startRequirements: ["Les deux joueurs connectés en même temps", "Connexion stable recommandée"],
    material: "arena_token",
    accent: "#ff6b2c",
  },
  configSchema: z.object({ durationSec: z.number().int().min(30).max(300) }),
  defaultConfig: { durationSec: 90 },
  actionSchema: z.object({ type: z.literal("dir"), dir: z.enum(["up", "down", "left", "right", "stop"]) }),
  tickMs: TICK_MS,

  setup({ seats, seed, config, now }: SetupContext<CCConfig>): CCState {
    if (seats.length !== 2) throw new Error("Choc des couleurs needs exactly 2 players");
    const rng = createRng(seed);
    const kinds: WildcardKind[] = ["turbo", "mirror", "swap-sides"];
    const durationMs = config.durationSec * 1000;
    const s: CCState = {
      w: W,
      h: H,
      cells: new Array(W * H).fill(-1),
      players: [...seats]
        .sort((a, b) => a.seat - b.seat)
        .map((seat) => ({
          id: seat.playerId,
          seat: seat.seat,
          name: seat.displayName,
          x: seat.seat === 0 ? 1 : W - 2,
          y: seat.seat === 0 ? 1 : H - 2,
          dir: null,
          frozenUntil: 0,
          painted: 0,
          bombs: 0,
        })),
      powers: [],
      nextPowerAt: 3000,
      nextPowerId: 1,
      clock: -3000, // 3s countdown before the game clock reaches 0
      durationMs,
      countdownMs: 3000,
      lastTickAt: now,
      paused: false,
      wildcard: { kind: rng.pick(kinds), at: Math.floor(durationMs / 2), until: Math.floor(durationMs / 2) + WILDCARD_MS, triggered: false },
      rng: rng.state,
      finished: false,
      log: [],
    };
    for (const p of s.players) paint(s, p, p.x, p.y);
    for (const p of s.players) p.painted = 0;
    return s;
  },

  applyAction(state, playerId, action) {
    if (state.finished) return { ok: false, error: "La partie est terminée." };
    const s = clone(state);
    const p = s.players.find((pl) => pl.id === playerId);
    if (!p) return { ok: false, error: "Joueur inconnu." };
    p.dir = action.dir === "stop" ? null : action.dir;
    return { ok: true, state: s };
  },

  tick(state, { now }: ActionContext) {
    const s = clone(state);
    const events: GameEvent[] = [];
    const delta = Math.min(Math.max(0, now - s.lastTickAt), 500);
    s.lastTickAt = now;
    if (s.finished || s.paused) return { state: s };
    s.clock += delta;
    if (s.clock < 0) return { state: s }; // countdown

    if (!s.wildcard.triggered && s.clock >= s.wildcard.at) {
      s.wildcard.triggered = true;
      events.push({ type: "wildcard", payload: { kind: s.wildcard.kind } });
      s.log.push(`Joker : ${JOKER_LABELS[s.wildcard.kind]}`);
      if (s.wildcard.kind === "swap-sides") {
        const [a, b] = s.players;
        [a.x, b.x] = [b.x, a.x];
        [a.y, b.y] = [b.y, a.y];
      }
    }
    if (s.clock >= s.nextPowerAt) {
      spawnPower(s);
      s.nextPowerAt += POWER_INTERVAL;
    }
    const turbo = wildcardActive(s) && s.wildcard.kind === "turbo";
    // Alternate move order each tick so no seat has a systematic priority.
    const order = Math.floor(s.clock / TICK_MS) % 2 === 0 ? s.players : [...s.players].reverse();
    for (let k = 0; k < (turbo ? 2 : 1); k++) for (const p of order) step(s, p, events);
    finishIfOver(s);
    return { state: s, events };
  },

  getView(s, playerId): CCView {
    const me = s.players.find((p) => p.id === playerId)?.seat ?? -1;
    return {
      me,
      w: s.w,
      h: s.h,
      cells: s.cells,
      players: s.players.map(({ painted: _p, bombs: _b, ...rest }) => rest),
      powers: s.powers,
      clock: s.clock,
      durationMs: s.durationMs,
      countdownMs: s.countdownMs,
      paused: s.paused,
      wildcard: {
        kind: s.wildcard.triggered ? s.wildcard.kind : null,
        // The wildcard kind stays secret until it triggers.
        announced: s.wildcard.triggered,
        active: wildcardActive(s),
        at: s.wildcard.at,
        until: s.wildcard.until,
      },
      scores: ccScores(s),
      finished: s.finished,
    };
  },

  getOutcome(s): Outcome | null {
    if (!s.finished) return null;
    const scores = ccScores(s);
    const [a, b] = s.players;
    const byId = { [a.id]: scores[a.seat], [b.id]: scores[b.seat] };
    if (s.forfeitedBy) {
      const winner = s.players.find((p) => p.id !== s.forfeitedBy)!;
      return {
        relation: "versus",
        winnerId: winner.id,
        scores: byId,
        reason: "Abandon",
        highlights: [],
        forfeitedBy: s.forfeitedBy,
        stats: { cellsA: scores[0], cellsB: scores[1] },
      };
    }
    const winnerId = scores[a.seat] === scores[b.seat] ? null : scores[a.seat] > scores[b.seat] ? a.id : b.id;
    const total = s.w * s.h;
    const highlights: string[] = [];
    for (const p of s.players) {
      if (p.bombs > 0) highlights.push(`${p.name} a déclenché ${p.bombs} bombe(s) de peinture`);
      highlights.push(`${p.name} a peint ${p.painted} cases au total`);
    }
    highlights.push(`Joker de mi-temps : ${JOKER_LABELS[s.wildcard.kind]}`);
    return {
      relation: "versus",
      winnerId,
      scores: byId,
      reason: winnerId === null ? "Égalité parfaite" : `${Math.max(...scores)} cases sur ${total}`,
      highlights,
      stats: { cellsA: scores[0], cellsB: scores[1], neutral: total - scores[0] - scores[1] },
    };
  },

  forfeit(state, playerId) {
    const s = clone(state);
    s.finished = true;
    s.forfeitedBy = playerId;
    return s;
  },

  pause(state, { now }) {
    return { ...clone(state), paused: true, lastTickAt: now };
  },
  resume(state, { now }) {
    return { ...clone(state), paused: false, lastTickAt: now };
  },
};
