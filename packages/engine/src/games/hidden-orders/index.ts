import { z } from "zod";
import { createRng } from "../../sdk/rng";
import { clone } from "../../sdk/util";
import type { GameDefinition, GameEvent, Outcome, PlayerId, SetupContext } from "../../sdk/types";

/**
 * ORDRES SECRETS — Love Wars. Turn-based, versus, simultaneous secret orders.
 *
 * 7×7 tactical grid. Each player commands 3 units (Chevalier, Archer, Éclaireur).
 * Every round both players secretly submit one order per alive unit; when both
 * have submitted, the round resolves deterministically:
 *
 *  1. MOVEMENT — step by step, simultaneously (step 1 for every mover, then step 2 for
 *     the Scouts that are still moving):
 *       - if two or more units want to enter the same cell, they all stay ("bump");
 *       - two units cannot swap cells (each wants the other's cell) → both blocked;
 *       - entering a cell occupied by a unit that is not successfully leaving it → blocked.
 *     A bumped/blocked unit stops for the rest of the round.
 *  2. ATTACKS — simultaneous, against whatever stands on the target cell AFTER movement
 *     (so dodging works). Melee hits the unit on the target cell if it is an enemy.
 *     Arrows fly in a straight line and stop at the first unit met (an ally blocks the
 *     arrow without damage). A defending unit takes 1 less damage (min 0). No friendly fire.
 *  3. DEATHS — units at 0 hp are removed (alive = false).
 *  4. SCORING — each relic occupied by a player's unit gives that player 1 point.
 *
 * Victory (checked after each round, in this order):
 *  - a side has no units left → the other side wins (both eliminated → higher score, else draw);
 *  - a player reaches targetScore → higher score wins (tie → draw);
 *  - after maxRounds → higher score wins (tie → draw).
 */

export const HIDDEN_ORDERS_ID = "hidden-orders";

export type Coord = [number, number];
export type HOUnitKind = "knight" | "archer" | "scout";

export interface HOUnit {
  /** e.g. "0-knight", "1-archer". */
  id: string;
  kind: HOUnitKind;
  seat: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Enemy units this unit helped to eliminate. */
  kills: number;
}

export type HOOrder =
  | { unitId: string; kind: "move"; path: Coord[] }
  | { unitId: string; kind: "attack"; target: Coord }
  | { unitId: string; kind: "defend" }
  | { unitId: string; kind: "hold" };

export type HOAction = { type: "submit"; round: number; orders: HOOrder[] };

export interface HOConfig {
  targetScore: number;
  maxRounds: number;
}

export interface HOMoveEvent {
  unitId: string;
  from: Coord;
  to: Coord;
  /** Cells actually traversed (excluding start). */
  path: Coord[];
  result: "ok" | "bump" | "blocked";
}

export interface HOAttackEvent {
  unitId: string;
  target: Coord;
  victimId: string | null;
  damage: number;
  result: "hit" | "defended" | "miss" | "blocked";
}

export interface HODeathEvent {
  unitId: string;
  seat: number;
  killedBy: string[];
}

export interface HOPointEvent {
  seat: number;
  playerId: PlayerId;
  relic: Coord;
  unitId: string;
}

export interface HOResolution {
  round: number;
  /** Orders revealed after resolution, indexed by seat. */
  orders: HOOrder[][];
  moves: HOMoveEvent[];
  attacks: HOAttackEvent[];
  deaths: HODeathEvent[];
  points: HOPointEvent[];
  scores: number[];
  log: string[];
}

export interface HOPlayer {
  id: PlayerId;
  seat: number;
  name: string;
}

export interface HOState {
  w: number;
  h: number;
  obstacles: Coord[];
  relics: Coord[];
  units: HOUnit[];
  players: HOPlayer[];
  scores: number[];
  round: number;
  maxRounds: number;
  targetScore: number;
  /** Pending secret orders for the current round, indexed by seat (null = not submitted). */
  pending: (HOOrder[] | null)[];
  history: HOResolution[];
  lastResolution: HOResolution | null;
  rng: number;
  finished: boolean;
  /** Winning seat, null = draw (only meaningful when finished). */
  winnerSeat: number | null;
  endReason: string;
  forfeitedBy?: PlayerId;
}

export interface HOView {
  /** Viewer seat, -1 for a non-player. */
  me: number;
  w: number;
  h: number;
  obstacles: Coord[];
  relics: Coord[];
  units: HOUnit[];
  players: (HOPlayer & { score: number; submitted: boolean })[];
  scores: number[];
  round: number;
  maxRounds: number;
  targetScore: number;
  /** Viewer's own pending orders for the current round (never the opponent's). */
  myOrders: HOOrder[] | null;
  lastResolution: HOResolution | null;
  history: HOResolution[];
  finished: boolean;
  winnerSeat: number | null;
  endReason: string;
}

const SIZE = 7;
const RELICS: Coord[] = [
  [1, 3],
  [3, 3],
  [5, 3],
];
const OBSTACLE_PAIRS = 2;

export const UNIT_STATS: Record<HOUnitKind, { hp: number; move: number; dmg: number; range: number; name: string }> = {
  knight: { hp: 3, move: 1, dmg: 2, range: 1, name: "Chevalier" },
  archer: { hp: 2, move: 1, dmg: 1, range: 3, name: "Archer" },
  scout: { hp: 2, move: 2, dmg: 1, range: 1, name: "Éclaireur" },
};

/** Seat 0 spawn (row 6). Seat 1 is the point mirror through the center. */
const SPAWN: { kind: HOUnitKind; x: number; y: number }[] = [
  { kind: "archer", x: 1, y: 6 },
  { kind: "knight", x: 3, y: 6 },
  { kind: "scout", x: 5, y: 6 },
];

const mirror = ([x, y]: Coord): Coord => [SIZE - 1 - x, SIZE - 1 - y];
const same = (a: Coord, b: Coord) => a[0] === b[0] && a[1] === b[1];
const key = (x: number, y: number) => `${x},${y}`;
const inBounds = (s: Pick<HOState, "w" | "h">, x: number, y: number) => x >= 0 && y >= 0 && x < s.w && y < s.h;
const isObstacle = (s: Pick<HOState, "obstacles">, x: number, y: number) => s.obstacles.some((o) => o[0] === x && o[1] === y);
const adjacent = (a: Coord, b: Coord) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;

function unitLabel(s: HOState, u: HOUnit) {
  return `${UNIT_STATS[u.kind].name} de ${s.players.find((p) => p.seat === u.seat)?.name ?? `J${u.seat + 1}`}`;
}

function aliveUnitAt(s: HOState, x: number, y: number) {
  return s.units.find((u) => u.alive && u.x === x && u.y === y);
}

/** Returns an error message, or null if the order is legal for the current board. */
function validateOrder(s: HOState, seat: number, o: HOOrder): string | null {
  const u = s.units.find((un) => un.id === o.unitId);
  if (!u) return `Unité inconnue : ${o.unitId}.`;
  if (u.seat !== seat) return "Tu ne peux pas donner d'ordre aux unités adverses.";
  if (!u.alive) return "Cette unité est éliminée.";
  const stats = UNIT_STATS[u.kind];
  if (o.kind === "move") {
    if (o.path.length < 1) return "Le chemin est vide.";
    if (o.path.length > stats.move) return `${stats.name} : déplacement limité à ${stats.move} case(s).`;
    let prev: Coord = [u.x, u.y];
    for (const c of o.path) {
      if (!inBounds(s, c[0], c[1])) return "Déplacement hors du plateau.";
      if (!adjacent(prev, c)) return "Chaque pas doit être orthogonal et adjacent.";
      if (isObstacle(s, c[0], c[1])) return "Un obstacle bloque le chemin.";
      prev = c;
    }
    return null;
  }
  if (o.kind === "attack") {
    const [tx, ty] = o.target;
    if (!inBounds(s, tx, ty)) return "Cible hors du plateau.";
    if (isObstacle(s, tx, ty)) return "Impossible de viser un obstacle.";
    const dx = tx - u.x;
    const dy = ty - u.y;
    if (dx !== 0 && dy !== 0) return "L'attaque doit être en ligne droite (orthogonale).";
    const dist = Math.abs(dx) + Math.abs(dy);
    if (dist === 0) return "Une unité ne peut pas s'attaquer elle-même.";
    if (dist > stats.range) return `${stats.name} : portée maximale ${stats.range}.`;
    // Arrows cannot pass through obstacles (units are checked at resolution time).
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    for (let i = 1; i < dist; i++) if (isObstacle(s, u.x + sx * i, u.y + sy * i)) return "Un obstacle bloque la ligne de tir.";
    return null;
  }
  return null;
}

/** Movement phase (see header). Mutates units, returns move events. */
function resolveMovement(s: HOState, orders: HOOrder[][]): HOMoveEvent[] {
  const movers = new Map<string, { unit: HOUnit; path: Coord[]; done: number; result: HOMoveEvent["result"]; from: Coord }>();
  for (const list of orders)
    for (const o of list) {
      if (o.kind !== "move") continue;
      const unit = s.units.find((u) => u.id === o.unitId && u.alive);
      if (unit) movers.set(unit.id, { unit, path: o.path, done: 0, result: "ok", from: [unit.x, unit.y] });
    }
  const maxLen = Math.max(0, ...[...movers.values()].map((m) => m.path.length));
  for (let step = 0; step < maxLen; step++) {
    const active = [...movers.values()].filter((m) => m.result === "ok" && m.path.length > step);
    if (active.length === 0) break;
    const want = new Map<string, Coord>(active.map((m) => [m.unit.id, m.path[step]]));
    const blocked = new Set<string>();
    // Same destination → bump.
    const byDest = new Map<string, string[]>();
    for (const [id, c] of want) byDest.set(key(c[0], c[1]), [...(byDest.get(key(c[0], c[1])) ?? []), id]);
    for (const ids of byDest.values())
      if (ids.length > 1)
        for (const id of ids) {
          movers.get(id)!.result = "bump";
          blocked.add(id);
        }
    // Swaps → both blocked.
    for (const m of active) {
      const c = want.get(m.unit.id)!;
      const other = aliveUnitAt(s, c[0], c[1]);
      if (other && want.has(other.id)) {
        const oc = want.get(other.id)!;
        if (oc[0] === m.unit.x && oc[1] === m.unit.y) {
          blocked.add(m.unit.id);
          blocked.add(other.id);
        }
      }
    }
    // Obstacles (defensive; validated at submission).
    for (const m of active) {
      const c = want.get(m.unit.id)!;
      if (isObstacle(s, c[0], c[1]) || !inBounds(s, c[0], c[1])) blocked.add(m.unit.id);
    }
    // Fixed point: occupied by a unit that does not successfully leave → blocked.
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of active) {
        if (blocked.has(m.unit.id)) continue;
        const c = want.get(m.unit.id)!;
        const occ = aliveUnitAt(s, c[0], c[1]);
        if (occ && occ.id !== m.unit.id && (!want.has(occ.id) || blocked.has(occ.id))) {
          blocked.add(m.unit.id);
          changed = true;
        }
      }
    }
    for (const m of active) {
      if (blocked.has(m.unit.id)) {
        if (m.result === "ok") m.result = "blocked";
        continue;
      }
      const c = want.get(m.unit.id)!;
      m.unit.x = c[0];
      m.unit.y = c[1];
      m.done++;
    }
  }
  return [...movers.values()].map((m) => ({
    unitId: m.unit.id,
    from: m.from,
    to: [m.unit.x, m.unit.y] as Coord,
    path: m.path.slice(0, m.done),
    result: m.result,
  }));
}

function resolveRound(s: HOState): { events: GameEvent[] } {
  const orders = s.pending.map((p) => p ?? []);
  const log: string[] = [];
  const unitById = (id: string) => s.units.find((u) => u.id === id)!;
  const defending = new Set<string>();
  for (const list of orders) for (const o of list) if (o.kind === "defend") defending.add(o.unitId);

  // 1. Movement.
  const moves = resolveMovement(s, orders);
  for (const m of moves) {
    const u = unitById(m.unitId);
    if (m.result === "ok") log.push(`${unitLabel(s, u)} se déplace en (${m.to[0]},${m.to[1]}).`);
    else if (m.result === "bump") log.push(`${unitLabel(s, u)} percute une autre unité et reste en (${m.to[0]},${m.to[1]}).`);
    else log.push(`${unitLabel(s, u)} est bloqué en (${m.to[0]},${m.to[1]}).`);
  }
  for (const id of defending) log.push(`${unitLabel(s, unitById(id))} se met en défense.`);

  // 2. Attacks (simultaneous: damage accumulated, applied after).
  const attacks: HOAttackEvent[] = [];
  const damage = new Map<string, number>();
  const damagers = new Map<string, string[]>();
  for (const list of orders)
    for (const o of list) {
      if (o.kind !== "attack") continue;
      const a = unitById(o.unitId);
      if (!a.alive) continue;
      let victim: HOUnit | undefined;
      let result: HOAttackEvent["result"] = "miss";
      if (a.kind === "archer") {
        const dx = Math.sign(o.target[0] - a.x);
        const dy = Math.sign(o.target[1] - a.y);
        const dist = Math.abs(o.target[0] - a.x) + Math.abs(o.target[1] - a.y);
        for (let i = 1; i <= dist; i++) {
          const hit = aliveUnitAt(s, a.x + dx * i, a.y + dy * i);
          if (hit) {
            if (hit.seat !== a.seat) victim = hit;
            else result = "blocked";
            break;
          }
        }
      } else {
        const hit = aliveUnitAt(s, o.target[0], o.target[1]);
        if (hit && hit.seat !== a.seat) victim = hit;
      }
      let dmg = 0;
      if (victim) {
        dmg = Math.max(0, UNIT_STATS[a.kind].dmg - (defending.has(victim.id) ? 1 : 0));
        result = defending.has(victim.id) ? "defended" : "hit";
        damage.set(victim.id, (damage.get(victim.id) ?? 0) + dmg);
        if (dmg > 0) damagers.set(victim.id, [...(damagers.get(victim.id) ?? []), a.id]);
        log.push(`${unitLabel(s, a)} frappe ${unitLabel(s, victim)} : ${dmg} dégât(s)${result === "defended" ? " (défense)" : ""}.`);
      } else if (result === "blocked") {
        log.push(`La flèche de ${unitLabel(s, a)} est arrêtée par une unité alliée.`);
      } else {
        log.push(`${unitLabel(s, a)} attaque (${o.target[0]},${o.target[1]}) mais ne touche personne.`);
      }
      attacks.push({ unitId: a.id, target: o.target, victimId: victim?.id ?? null, damage: dmg, result });
    }
  for (const [id, d] of damage) unitById(id).hp = Math.max(0, unitById(id).hp - d);

  // 3. Deaths.
  const deaths: HODeathEvent[] = [];
  for (const u of s.units) {
    if (u.alive && u.hp <= 0) {
      u.alive = false;
      const killedBy = damagers.get(u.id) ?? [];
      for (const k of killedBy) unitById(k).kills++;
      deaths.push({ unitId: u.id, seat: u.seat, killedBy });
      log.push(`${unitLabel(s, u)} est éliminé.`);
    }
  }

  // 4. Relic scoring.
  const points: HOPointEvent[] = [];
  for (const r of s.relics) {
    const occ = aliveUnitAt(s, r[0], r[1]);
    if (!occ) continue;
    s.scores[occ.seat]++;
    const player = s.players.find((p) => p.seat === occ.seat)!;
    points.push({ seat: occ.seat, playerId: player.id, relic: r, unitId: occ.id });
    log.push(`${unitLabel(s, occ)} tient la relique (${r[0]},${r[1]}) : +1 pour ${player.name}.`);
  }

  const resolution: HOResolution = {
    round: s.round,
    orders,
    moves,
    attacks,
    deaths,
    points,
    scores: [...s.scores],
    log,
  };
  s.history.push(resolution);
  s.lastResolution = resolution;
  s.pending = [null, null];

  // Victory.
  const alive = [0, 1].map((seat) => s.units.some((u) => u.seat === seat && u.alive));
  const byScore = () => (s.scores[0] === s.scores[1] ? null : s.scores[0] > s.scores[1] ? 0 : 1);
  if (!alive[0] || !alive[1]) {
    s.finished = true;
    if (!alive[0] && !alive[1]) {
      s.winnerSeat = byScore();
      s.endReason = "Les deux armées sont anéanties";
    } else {
      s.winnerSeat = alive[0] ? 0 : 1;
      s.endReason = "Armée adverse anéantie";
    }
  } else if (s.scores.some((sc) => sc >= s.targetScore)) {
    s.finished = true;
    s.winnerSeat = byScore();
    s.endReason = s.winnerSeat === null ? "Objectif atteint ex æquo" : `Objectif de ${s.targetScore} points atteint`;
  } else if (s.round >= s.maxRounds) {
    s.finished = true;
    s.winnerSeat = byScore();
    s.endReason = s.winnerSeat === null ? "Égalité au dernier tour" : `Meilleur score après ${s.maxRounds} tours`;
  } else {
    s.round++;
  }
  const events: GameEvent[] = [{ type: "round-resolved", payload: { round: resolution.round } }];
  if (s.finished) events.push({ type: "finished", payload: { winnerSeat: s.winnerSeat } });
  return { events };
}

const coordSchema = z.tuple([z.number().int(), z.number().int()]);
const orderSchema = z.discriminatedUnion("kind", [
  z.object({ unitId: z.string(), kind: z.literal("move"), path: z.array(coordSchema).max(4) }),
  z.object({ unitId: z.string(), kind: z.literal("attack"), target: coordSchema }),
  z.object({ unitId: z.string(), kind: z.literal("defend") }),
  z.object({ unitId: z.string(), kind: z.literal("hold") }),
]);

export const hiddenOrders: GameDefinition<HOState, HOAction, HOConfig, HOView> = {
  manifest: {
    id: HIDDEN_ORDERS_ID,
    version: "1.0.0",
    universe: "love-wars",
    name: "Ordres secrets",
    tagline: "Chacun donne ses ordres en secret, puis la manche se joue.",
    description:
      "Un duel tactique sur une grille 7×7 : chaque tour, vous donnez en secret les ordres de vos trois unités, puis tout se résout en même temps. Anticipe, esquive et tiens les reliques.",
    rules: [
      "Chaque joueur commande un Chevalier (3 PV, déplacement 1, attaque adjacente : 2 dégâts), un Archer (2 PV, déplacement 1, tir en ligne droite jusqu'à 3 cases : 1 dégât) et un Éclaireur (2 PV, déplacement jusqu'à 2 cases, attaque adjacente : 1 dégât).",
      "Chaque tour, donne un ordre secret à chacune de tes unités : se déplacer, attaquer une case, se défendre ou attendre. Une unité sans ordre attend.",
      "Quand les deux joueurs ont validé, les déplacements se résolvent d'abord, pas à pas : deux unités qui visent la même case restent sur place, et on ne peut pas se croiser.",
      "Les attaques visent une case : si la cible s'est déplacée, l'attaque tombe dans le vide. Les flèches s'arrêtent sur la première unité rencontrée et ne traversent pas les obstacles.",
      "Une unité en défense subit 1 dégât de moins.",
      "En fin de tour, chaque relique occupée par une de tes unités te rapporte 1 point.",
      "Le premier à atteindre le score cible gagne. Une armée anéantie perd. Sinon, le meilleur score à la fin du dernier tour l'emporte.",
    ],
    durationMinutes: [10, 25],
    difficulty: 2,
    players: { min: 2, max: 2 },
    relation: "versus",
    timing: "turn-based",
    modes: ["duo-async", "duo-realtime"],
    categories: ["competition", "strategy", "async", "reflection"],
    roles: [],
    startRequirements: ["Deux joueurs", "Peut se jouer en asynchrone"],
    material: "strategy_seal",
    accent: "#15151c",
  },
  configSchema: z.object({
    targetScore: z.number().int().min(1).max(50),
    maxRounds: z.number().int().min(1).max(50),
  }),
  defaultConfig: { targetScore: 8, maxRounds: 12 },
  actionSchema: z.object({
    type: z.literal("submit"),
    round: z.number().int(),
    orders: z.array(orderSchema).max(3),
  }),

  setup({ seats, seed, config }: SetupContext<HOConfig>): HOState {
    if (seats.length !== 2) throw new Error("Ordres secrets needs exactly 2 players");
    const rng = createRng(seed);
    const spawnCells = SPAWN.flatMap((sp) => [[sp.x, sp.y] as Coord, mirror([sp.x, sp.y])]);
    // Obstacle candidates on the seat-1 half (row 2, plus row 3 left of center); each is
    // mirrored through the center so the board is perfectly fair.
    const candidates: Coord[] = [];
    for (let x = 0; x < SIZE; x++) candidates.push([x, 2]);
    candidates.push([0, 3], [2, 3]);
    const usable = candidates.filter(
      (c) => !RELICS.some((r) => same(r, c)) && !spawnCells.some((sc) => same(sc, c)) && !same(c, mirror(c)),
    );
    const picked = rng.shuffle(usable).slice(0, OBSTACLE_PAIRS);
    const obstacles: Coord[] = picked.flatMap((c) => [c, mirror(c)]);
    const players = [...seats]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({ id: p.playerId, seat: p.seat, name: p.displayName }));
    const units: HOUnit[] = [];
    for (const seat of [0, 1])
      for (const sp of SPAWN) {
        const [x, y] = seat === 0 ? [sp.x, sp.y] : mirror([sp.x, sp.y]);
        const hp = UNIT_STATS[sp.kind].hp;
        units.push({ id: `${seat}-${sp.kind}`, kind: sp.kind, seat, x, y, hp, maxHp: hp, alive: true, kills: 0 });
      }
    return {
      w: SIZE,
      h: SIZE,
      obstacles,
      relics: RELICS.map((r) => [r[0], r[1]] as Coord),
      units,
      players,
      scores: [0, 0],
      round: 1,
      maxRounds: config.maxRounds,
      targetScore: config.targetScore,
      pending: [null, null],
      history: [],
      lastResolution: null,
      rng: rng.state,
      finished: false,
      winnerSeat: null,
      endReason: "",
    };
  },

  applyAction(state, playerId, action) {
    if (state.finished) return { ok: false, error: "La partie est terminée." };
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: "Joueur inconnu." };
    if (action.type !== "submit") return { ok: false, error: "Action inconnue." };
    if (action.round !== state.round) return { ok: false, error: "Ces ordres concernent un tour déjà résolu." };
    const seen = new Set<string>();
    for (const o of action.orders) {
      if (seen.has(o.unitId)) return { ok: false, error: "Une seule consigne par unité." };
      seen.add(o.unitId);
      const err = validateOrder(state, player.seat, o);
      if (err) return { ok: false, error: err };
    }
    const s = clone(state);
    // Alive units without an explicit order hold their position.
    const orders: HOOrder[] = clone(action.orders);
    for (const u of s.units)
      if (u.seat === player.seat && u.alive && !seen.has(u.id)) orders.push({ unitId: u.id, kind: "hold" });
    // Overwriting is allowed while the round is open (the round resolves as soon as both submitted).
    s.pending[player.seat] = orders;
    const events: GameEvent[] = [{ type: "submitted", payload: { seat: player.seat, round: s.round } }];
    if (s.pending.every((p) => p !== null)) events.push(...resolveRound(s).events);
    return { ok: true, state: s, events };
  },

  getView(s, playerId): HOView {
    const me = s.players.find((p) => p.id === playerId)?.seat ?? -1;
    return clone({
      me,
      w: s.w,
      h: s.h,
      obstacles: s.obstacles,
      relics: s.relics,
      units: s.units,
      players: s.players.map((p) => ({ ...p, score: s.scores[p.seat], submitted: s.pending[p.seat] !== null })),
      scores: s.scores,
      round: s.round,
      maxRounds: s.maxRounds,
      targetScore: s.targetScore,
      // Only the viewer's own pending orders; the opponent's stay secret until resolution.
      myOrders: me >= 0 ? s.pending[me] : null,
      lastResolution: s.lastResolution,
      history: s.history,
      finished: s.finished,
      winnerSeat: s.winnerSeat,
      endReason: s.endReason,
    });
  },

  getOutcome(s): Outcome | null {
    if (!s.finished) return null;
    const [a, b] = s.players;
    const scores = { [a.id]: s.scores[a.seat], [b.id]: s.scores[b.seat] };
    // Kills counted from resolved deaths (a death credits the opponent of the fallen unit).
    const killsBySeat = [0, 0];
    for (const r of s.history) for (const d of r.deaths) killsBySeat[1 - d.seat]++;
    const stats: Record<string, number> = {
      rounds: s.history.length,
      scoreA: s.scores[0],
      scoreB: s.scores[1],
      killsA: killsBySeat[0],
      killsB: killsBySeat[1],
      unitsLeftA: s.units.filter((u) => u.seat === 0 && u.alive).length,
      unitsLeftB: s.units.filter((u) => u.seat === 1 && u.alive).length,
    };
    const highlights: string[] = [];
    const best = [...s.units].sort((x, y) => y.kills - x.kills)[0];
    if (best && best.kills > 0) highlights.push(`${unitLabel(s, best)} a éliminé ${best.kills} unité(s)`);
    const relicPoints = [0, 0];
    for (const r of s.history) for (const p of r.points) relicPoints[p.seat]++;
    for (const p of s.players)
      if (relicPoints[p.seat] > 0) highlights.push(`${p.name} a tenu les reliques ${relicPoints[p.seat]} fois`);
    const winnerOf = (seat: number | null) => (seat === null ? null : s.players.find((p) => p.seat === seat)!.id);
    if (s.forfeitedBy) {
      const winner = s.players.find((p) => p.id !== s.forfeitedBy)!;
      return { relation: "versus", winnerId: winner.id, scores, reason: "Abandon", highlights, forfeitedBy: s.forfeitedBy, stats };
    }
    return {
      relation: "versus",
      winnerId: winnerOf(s.winnerSeat),
      scores,
      reason: s.endReason,
      highlights,
      stats,
    };
  },

  forfeit(state, playerId) {
    const s = clone(state);
    s.finished = true;
    s.forfeitedBy = playerId;
    s.pending = [null, null];
    const other = s.players.find((p) => p.id !== playerId);
    s.winnerSeat = other ? other.seat : null;
    s.endReason = "Abandon";
    return s;
  },

  awaiting(s) {
    if (s.finished) return [];
    return s.players.filter((p) => s.pending[p.seat] === null).map((p) => p.id);
  },
};
