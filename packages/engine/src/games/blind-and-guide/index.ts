import { z } from "zod";
import { createRng, type Rng } from "../../sdk/rng";
import { clone } from "../../sdk/util";
import type { ActionContext, GameDefinition, GameEvent, Outcome, PlayerId, SetupContext } from "../../sdk/types";

/**
 * GUIDE-MOI — Paradox. Realtime, coop, ~5 minutes.
 * The Walker explores a seeded maze but only sees a small radius around them.
 * The Guide sees the whole map (sentinels, crystals, shifting walls) but cannot
 * move: they can only place pings. Collect every crystal, then reach the exit.
 */

export const BLIND_AND_GUIDE_ID = "blind-and-guide";

export type BGDir = "up" | "down" | "left" | "right";
export type BGPingKind = "go" | "danger" | "crystal";
export type BGRole = "walker" | "guide";

export interface BGPoint {
  x: number;
  y: number;
}

export interface BGSentinel {
  id: number;
  /** Precomputed corridor path (static floor cells). The sentinel goes back and forth along it. */
  path: BGPoint[];
  /** Current index in path. */
  i: number;
  /** +1 or -1. */
  step: 1 | -1;
}

export interface BGCrystal {
  id: number;
  x: number;
  y: number;
  collected: boolean;
}

export interface BGShiftingWall {
  x: number;
  y: number;
  open: boolean;
}

export interface BGPing {
  id: number;
  x: number;
  y: number;
  kind: BGPingKind;
  /** Game clock ms at which the ping disappears. */
  expiresAt: number;
}

export interface BGState {
  w: number;
  h: number;
  /** Static grid: 1 = wall, 0 = floor. Shifting walls are stored as 1 here (see `shifting`). Row-major. */
  grid: number[];
  shifting: BGShiftingWall[];
  nextShiftAt: number;
  walkerId: PlayerId;
  guideId: PlayerId;
  names: Record<PlayerId, string>;
  walker: BGPoint;
  start: BGPoint;
  checkpoint: BGPoint;
  exit: BGPoint;
  crystals: BGCrystal[];
  sentinels: BGSentinel[];
  nextSentinelAt: number;
  pings: BGPing[];
  nextPingId: number;
  lives: number;
  livesLost: number;
  /** Game clock of the last accepted move (rate limiting). */
  lastMoveAt: number;
  moves: number;
  pingsPlaced: number;
  /** Game clock (ms of play, excluding countdown and pauses). */
  clock: number;
  durationMs: number;
  countdownMs: number;
  /** Wall time of last tick, used to advance the clock. */
  lastTickAt: number;
  paused: boolean;
  rng: number;
  finished: boolean;
  success: boolean;
  endReason?: "exit" | "timeout" | "lives" | "forfeit";
  forfeitedBy?: PlayerId;
  log: string[];
}

export interface BGConfig {
  durationSec: number;
  crystals: number;
  sentinels: number;
}

export type BGAction =
  | { type: "move"; dir: BGDir }
  | { type: "ping"; x: number; y: number; kind: BGPingKind }
  | { type: "clearPings" };

interface BGViewBase {
  w: number;
  h: number;
  clock: number;
  durationMs: number;
  countdownMs: number;
  paused: boolean;
  lives: number;
  crystalsCollected: number;
  crystalsTotal: number;
  exitOpen: boolean;
  pings: BGPing[];
  finished: boolean;
  success: boolean;
}

export interface BGWalkerView extends BGViewBase {
  role: "walker";
  /** Vision radius (Chebyshev). */
  radius: number;
  walker: BGPoint;
  /** Row-major; null = unknown (outside vision), 1 = wall, 0 = floor. */
  cells: (0 | 1 | null)[];
  /** Only objects inside the vision radius. */
  visibleCrystals: BGPoint[];
  visibleSentinels: BGPoint[];
  /** Exit position only when inside the vision radius. */
  visibleExit: BGPoint | null;
}

export interface BGGuideView extends BGViewBase {
  role: "guide";
  walker: BGPoint;
  checkpoint: BGPoint;
  /** Full current map: 1 = wall, 0 = floor (shifting walls in their current state). */
  cells: (0 | 1)[];
  crystals: BGPoint[];
  sentinels: (BGPoint & { id: number })[];
  exit: BGPoint;
  shifting: BGShiftingWall[];
  nextShiftAt: number;
}

export type BGView = BGWalkerView | BGGuideView;

const W = 15;
const H = 11;
const TICK_MS = 250;
const VISION_RADIUS = 2;
const MOVE_COOLDOWN_MS = 120;
const SENTINEL_STEP_MS = 650;
const SHIFT_INTERVAL_MS = 6000;
const PING_TTL_MS = 8000;
const MAX_PINGS = 3;
const START_LIVES = 3;
const EXTRA_OPENINGS = 6;
const SHIFTING_COUNT = 4;
const DELTA: Record<BGDir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const DIRS: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const idx = (s: Pick<BGState, "w">, x: number, y: number) => y * s.w + x;
const inBounds = (s: Pick<BGState, "w" | "h">, x: number, y: number) => x >= 0 && y >= 0 && x < s.w && y < s.h;
const same = (a: BGPoint, b: BGPoint) => a.x === b.x && a.y === b.y;

/** Current wall status of a cell, taking shifting walls into account. */
export function bgIsWall(s: Pick<BGState, "w" | "h" | "grid" | "shifting">, x: number, y: number): boolean {
  if (!inBounds(s, x, y)) return true;
  if (s.grid[y * s.w + x] === 0) return false;
  const sw = s.shifting.find((c) => c.x === x && c.y === y);
  return !(sw && sw.open);
}

export function bgSentinelPos(sn: BGSentinel): BGPoint {
  return sn.path[sn.i];
}

/** BFS distances over a predicate of walkable cells. -1 = unreachable. */
export function bgBfs(w: number, h: number, walkable: (x: number, y: number) => boolean, from: BGPoint): number[] {
  const dist = new Array(w * h).fill(-1);
  dist[from.y * w + from.x] = 0;
  const q: BGPoint[] = [from];
  for (let qi = 0; qi < q.length; qi++) {
    const { x, y } = q[qi];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (dist[ny * w + nx] >= 0 || !walkable(nx, ny)) continue;
      dist[ny * w + nx] = dist[y * w + x] + 1;
      q.push({ x: nx, y: ny });
    }
  }
  return dist;
}

function generateMaze(rng: Rng): { grid: number[]; shifting: BGShiftingWall[] } {
  const grid = new Array(W * H).fill(1);
  // Recursive backtracker (iterative) on odd coordinates.
  const stack: BGPoint[] = [{ x: 1, y: 1 }];
  grid[1 * W + 1] = 0;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = DIRS.map(([dx, dy]) => ({ x: cur.x + dx * 2, y: cur.y + dy * 2, wx: cur.x + dx, wy: cur.y + dy })).filter(
      (n) => n.x > 0 && n.y > 0 && n.x < W - 1 && n.y < H - 1 && grid[n.y * W + n.x] === 1,
    );
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const n = rng.pick(options);
    grid[n.wy * W + n.wx] = 0;
    grid[n.y * W + n.x] = 0;
    stack.push({ x: n.x, y: n.y });
  }
  // Candidate inner walls separating two floor cells: opening one only adds a shortcut (loop),
  // since the carved spanning tree already connects every cell.
  const candidates: BGPoint[] = [];
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      if (grid[y * W + x] !== 1) continue;
      const horiz = x % 2 === 0 && y % 2 === 1 && grid[y * W + x - 1] === 0 && grid[y * W + x + 1] === 0;
      const vert = x % 2 === 1 && y % 2 === 0 && grid[(y - 1) * W + x] === 0 && grid[(y + 1) * W + x] === 0;
      if (horiz || vert) candidates.push({ x, y });
    }
  const shuffled = rng.shuffle(candidates);
  for (const c of shuffled.slice(0, EXTRA_OPENINGS)) grid[c.y * W + c.x] = 0;
  const shifting = shuffled
    .slice(EXTRA_OPENINGS, EXTRA_OPENINGS + SHIFTING_COUNT)
    .map((c) => ({ x: c.x, y: c.y, open: rng.next() < 0.5 }));
  return { grid, shifting };
}

function placeCrystals(rng: Rng, grid: number[], start: BGPoint, exit: BGPoint, count: number): BGCrystal[] {
  const dist = bgBfs(W, H, (x, y) => grid[y * W + x] === 0, start);
  const cells: BGPoint[] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = dist[y * W + x];
      if (d >= 6 && !same({ x, y }, exit)) cells.push({ x, y });
    }
  // Prefer spreading crystals apart: greedy pick among shuffled cells with a min spacing, relaxing if needed.
  const shuffled = rng.shuffle(cells);
  const chosen: BGPoint[] = [];
  for (const minGap of [6, 4, 2, 0]) {
    for (const c of shuffled) {
      if (chosen.length >= count) break;
      if (chosen.some((o) => same(o, c))) continue;
      if (chosen.every((o) => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) >= minGap)) chosen.push(c);
    }
    if (chosen.length >= count) break;
  }
  return chosen.map((c, i) => ({ id: i + 1, x: c.x, y: c.y, collected: false }));
}

function placeSentinels(rng: Rng, grid: number[], forbidden: Set<number>, count: number): BGSentinel[] {
  const sentinels: BGSentinel[] = [];
  const used = new Set<number>(forbidden);
  const floor: BGPoint[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (grid[y * W + x] === 0) floor.push({ x, y });
  for (let attempt = 0; attempt < 300 && sentinels.length < count; attempt++) {
    const first = rng.pick(floor);
    if (used.has(first.y * W + first.x)) continue;
    const len = rng.int(4, 7);
    const path: BGPoint[] = [first];
    const inPath = new Set<number>([first.y * W + first.x]);
    while (path.length < len) {
      const cur = path[path.length - 1];
      const nexts = DIRS.map(([dx, dy]) => ({ x: cur.x + dx, y: cur.y + dy })).filter(
        (n) => grid[n.y * W + n.x] === 0 && !used.has(n.y * W + n.x) && !inPath.has(n.y * W + n.x),
      );
      if (nexts.length === 0) break;
      const n = rng.pick(nexts);
      path.push(n);
      inPath.add(n.y * W + n.x);
    }
    if (path.length < 3) continue;
    for (const k of inPath) used.add(k);
    sentinels.push({ id: sentinels.length + 1, path, i: rng.int(0, path.length - 1), step: rng.next() < 0.5 ? 1 : -1 });
  }
  return sentinels;
}

function crystalsCollected(s: BGState) {
  return s.crystals.filter((c) => c.collected).length;
}
function exitOpen(s: BGState) {
  return s.crystals.every((c) => c.collected);
}

/** Game clock "now" for an action arriving between two ticks. */
function effectiveClock(s: BGState, now: number) {
  if (s.paused) return s.clock;
  return s.clock + Math.min(Math.max(0, now - s.lastTickAt), 500);
}

function checkCollision(s: BGState, events: GameEvent[]) {
  if (s.finished) return;
  const hit = s.sentinels.find((sn) => same(bgSentinelPos(sn), s.walker));
  if (!hit) return;
  s.lives--;
  s.livesLost++;
  events.push({ type: "hit", payload: { x: s.walker.x, y: s.walker.y, lives: s.lives } });
  s.log.push(`Sentinelle ! Vies restantes : ${s.lives}`);
  if (s.lives <= 0) {
    s.finished = true;
    s.success = false;
    s.endReason = "lives";
    events.push({ type: "defeat", payload: { reason: "lives" } });
    return;
  }
  s.walker = { ...s.checkpoint };
}

function finishOnTimeout(s: BGState, events: GameEvent[]) {
  if (!s.finished && s.clock >= s.durationMs) {
    s.finished = true;
    s.success = false;
    s.endReason = "timeout";
    events.push({ type: "defeat", payload: { reason: "timeout" } });
  }
}

function teamScore(s: BGState) {
  if (s.forfeitedBy) return 0;
  const crystals = crystalsCollected(s);
  if (!s.success) return crystals * 10;
  const timeLeftSec = Math.max(0, Math.floor((s.durationMs - Math.max(0, s.clock)) / 1000));
  return timeLeftSec * 2 + s.lives * 50 + crystals * 30;
}

export const blindAndGuide: GameDefinition<BGState, BGAction, BGConfig, BGView> = {
  manifest: {
    id: BLIND_AND_GUIDE_ID,
    version: "1.0.0",
    universe: "paradox",
    name: "Guide-moi",
    tagline: "L'un se déplace sans voir la carte, l'autre la voit et le guide.",
    description:
      "L'Explorateur avance dans un labyrinthe plongé dans le noir et ne voit que deux cases autour de lui. Le Guide voit tout le plan : sentinelles, cristaux, murs mouvants. Ensemble, récupérez les cristaux temporels et atteignez la sortie avant la fin du chrono.",
    rules: [
      "L'Explorateur se déplace avec les flèches, ZQSD/WASD ou le pad tactile. Il ne voit que les cases à 2 pas autour de lui.",
      "Le Guide voit toute la carte mais ne peut pas bouger : il place des repères (Aller, Danger, Cristal), 3 au maximum, qui disparaissent après 8 secondes.",
      "Récupérez tous les cristaux pour ouvrir la sortie, puis atteignez-la.",
      "Les sentinelles patrouillent dans les couloirs : un contact coûte une vie et renvoie l'Explorateur au dernier point de contrôle (départ ou dernier cristal ramassé).",
      "Certains murs s'ouvrent et se ferment toutes les 6 secondes : ce sont des raccourcis, jamais le seul chemin.",
      "3 vies et un temps limité. Plus il reste de temps et de vies, plus le score d'équipe est élevé.",
    ],
    durationMinutes: [4, 6],
    difficulty: 2,
    players: { min: 2, max: 2 },
    relation: "coop",
    timing: "realtime",
    modes: ["duo-realtime"],
    categories: ["coop", "reflection", "adventure"],
    roles: [
      {
        id: "walker",
        name: "L'Explorateur",
        description: "Contrôle le personnage dans le labyrinthe, mais ne voit qu'un petit rayon autour de lui.",
      },
      {
        id: "guide",
        name: "Le Guide",
        description: "Voit toute la carte, les sentinelles et les murs mouvants, mais ne peut que placer des repères.",
      },
    ],
    startRequirements: ["Les deux joueurs connectés en même temps", "Un Explorateur et un Guide", "Communication recommandée (vocal ou chat)"],
    material: "chrono_shard",
    accent: "#2f4bff",
  },
  configSchema: z.object({
    durationSec: z.number().int().min(60).max(900),
    crystals: z.number().int().min(1).max(6),
    sentinels: z.number().int().min(0).max(4),
  }),
  defaultConfig: { durationSec: 300, crystals: 3, sentinels: 3 },
  actionSchema: z.discriminatedUnion("type", [
    z.object({ type: z.literal("move"), dir: z.enum(["up", "down", "left", "right"]) }),
    z.object({
      type: z.literal("ping"),
      x: z.number().int(),
      y: z.number().int(),
      kind: z.enum(["go", "danger", "crystal"]),
    }),
    z.object({ type: z.literal("clearPings") }),
  ]),
  tickMs: TICK_MS,

  setup({ seats, seed, config, now }: SetupContext<BGConfig>): BGState {
    if (seats.length !== 2) throw new Error("Guide-moi needs exactly 2 players");
    const sorted = [...seats].sort((a, b) => a.seat - b.seat);
    const rolesOk =
      sorted.some((p) => p.role === "walker") && sorted.some((p) => p.role === "guide") && sorted[0].role !== sorted[1].role;
    const walkerSeat = rolesOk ? sorted.find((p) => p.role === "walker")! : sorted[0];
    const guideSeat = rolesOk ? sorted.find((p) => p.role === "guide")! : sorted[1];

    const rng = createRng(seed);
    const { grid, shifting } = generateMaze(rng);
    const start = { x: 1, y: 1 };
    const exit = { x: W - 2, y: H - 2 };
    const crystals = placeCrystals(rng, grid, start, exit, config.crystals);

    const forbidden = new Set<number>();
    const startDist = bgBfs(W, H, (x, y) => grid[y * W + x] === 0, start);
    startDist.forEach((d, i) => {
      if (d >= 0 && d <= 4) forbidden.add(i);
    });
    forbidden.add(exit.y * W + exit.x);
    for (const c of crystals) forbidden.add(c.y * W + c.x);
    const sentinels = placeSentinels(rng, grid, forbidden, config.sentinels);

    return {
      w: W,
      h: H,
      grid,
      shifting,
      nextShiftAt: SHIFT_INTERVAL_MS,
      walkerId: walkerSeat.playerId,
      guideId: guideSeat.playerId,
      names: { [walkerSeat.playerId]: walkerSeat.displayName, [guideSeat.playerId]: guideSeat.displayName },
      walker: { ...start },
      start,
      checkpoint: { ...start },
      exit,
      crystals,
      sentinels,
      nextSentinelAt: SENTINEL_STEP_MS,
      pings: [],
      nextPingId: 1,
      lives: START_LIVES,
      livesLost: 0,
      lastMoveAt: -1_000_000,
      moves: 0,
      pingsPlaced: 0,
      clock: -3000, // 3s countdown before the game clock reaches 0
      durationMs: config.durationSec * 1000,
      countdownMs: 3000,
      lastTickAt: now,
      paused: false,
      rng: rng.state,
      finished: false,
      success: false,
      log: [],
    };
  },

  applyAction(state, playerId, action, { now }) {
    if (state.finished) return { ok: false, error: "La partie est terminée." };
    if (playerId !== state.walkerId && playerId !== state.guideId) return { ok: false, error: "Joueur inconnu." };
    if (state.paused) return { ok: false, error: "La partie est en pause." };
    const isWalker = playerId === state.walkerId;
    const t = effectiveClock(state, now);

    if (action.type === "move") {
      if (!isWalker) return { ok: false, error: "Seul l'Explorateur peut se déplacer." };
      if (t < 0) return { ok: false, error: "Le décompte n'est pas terminé." };
      if (t - state.lastMoveAt < MOVE_COOLDOWN_MS) return { ok: false, error: "Doucement ! Déplacement trop rapide." };
      const [dx, dy] = DELTA[action.dir];
      const nx = state.walker.x + dx;
      const ny = state.walker.y + dy;
      if (bgIsWall(state, nx, ny)) return { ok: false, error: "Un mur bloque le passage." };
      const s = clone(state);
      const events: GameEvent[] = [];
      s.walker = { x: nx, y: ny };
      s.lastMoveAt = t;
      s.moves++;
      const crystal = s.crystals.find((c) => !c.collected && c.x === nx && c.y === ny);
      if (crystal) {
        crystal.collected = true;
        s.checkpoint = { x: nx, y: ny };
        events.push({ type: "crystal", payload: { id: crystal.id, collected: crystalsCollected(s), total: s.crystals.length } });
        s.log.push(`Cristal ${crystalsCollected(s)}/${s.crystals.length}`);
        if (exitOpen(s)) events.push({ type: "exitOpen" });
      }
      checkCollision(s, events);
      if (!s.finished && same(s.walker, s.exit) && exitOpen(s)) {
        s.finished = true;
        s.success = true;
        s.endReason = "exit";
        events.push({ type: "victory" });
      }
      return { ok: true, state: s, events };
    }

    if (action.type === "ping") {
      if (isWalker) return { ok: false, error: "Seul le Guide peut placer des repères." };
      if (!inBounds(state, action.x, action.y)) return { ok: false, error: "Repère hors de la carte." };
      const s = clone(state);
      s.pings.push({ id: s.nextPingId++, x: action.x, y: action.y, kind: action.kind, expiresAt: Math.max(0, t) + PING_TTL_MS });
      // Keep at most MAX_PINGS active pings: the oldest one disappears.
      while (s.pings.length > MAX_PINGS) s.pings.shift();
      s.pingsPlaced++;
      return { ok: true, state: s, events: [{ type: "ping", payload: { x: action.x, y: action.y, kind: action.kind } }] };
    }

    // clearPings
    if (isWalker) return { ok: false, error: "Seul le Guide peut effacer les repères." };
    const s = clone(state);
    s.pings = [];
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

    // Pings expire.
    s.pings = s.pings.filter((p) => p.expiresAt > s.clock);

    // Shifting walls (never close on the walker).
    if (s.clock >= s.nextShiftAt) {
      for (const sw of s.shifting) {
        if (sw.open && same(sw, s.walker)) continue;
        sw.open = !sw.open;
      }
      s.nextShiftAt += SHIFT_INTERVAL_MS;
      events.push({ type: "shift" });
    }

    // Sentinels patrol.
    while (!s.finished && s.clock >= s.nextSentinelAt) {
      for (const sn of s.sentinels) {
        if (sn.path.length < 2) continue;
        let ni = sn.i + sn.step;
        if (ni < 0 || ni >= sn.path.length) {
          sn.step = sn.step === 1 ? -1 : 1;
          ni = sn.i + sn.step;
        }
        sn.i = ni;
      }
      s.nextSentinelAt += SENTINEL_STEP_MS;
      checkCollision(s, events);
    }

    finishOnTimeout(s, events);
    return { state: s, events };
  },

  getView(s, playerId): BGView {
    const base: BGViewBase = {
      w: s.w,
      h: s.h,
      clock: s.clock,
      durationMs: s.durationMs,
      countdownMs: s.countdownMs,
      paused: s.paused,
      lives: s.lives,
      crystalsCollected: crystalsCollected(s),
      crystalsTotal: s.crystals.length,
      exitOpen: exitOpen(s),
      pings: s.pings.map((p) => ({ ...p })),
      finished: s.finished,
      success: s.success,
    };
    if (playerId === s.guideId) {
      const cells: (0 | 1)[] = [];
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) cells.push(bgIsWall(s, x, y) ? 1 : 0);
      return {
        ...base,
        role: "guide",
        walker: { ...s.walker },
        checkpoint: { ...s.checkpoint },
        cells,
        crystals: s.crystals.filter((c) => !c.collected).map((c) => ({ x: c.x, y: c.y })),
        sentinels: s.sentinels.map((sn) => ({ id: sn.id, ...bgSentinelPos(sn) })),
        exit: { ...s.exit },
        shifting: s.shifting.map((sw) => ({ ...sw })),
        nextShiftAt: s.nextShiftAt,
      };
    }
    // Walker (and anyone else): strictly limited to the vision radius.
    const visible = (x: number, y: number) =>
      Math.max(Math.abs(x - s.walker.x), Math.abs(y - s.walker.y)) <= VISION_RADIUS;
    const cells: (0 | 1 | null)[] = [];
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) cells.push(visible(x, y) ? (bgIsWall(s, x, y) ? 1 : 0) : null);
    return {
      ...base,
      role: "walker",
      radius: VISION_RADIUS,
      walker: { ...s.walker },
      cells,
      visibleCrystals: s.crystals.filter((c) => !c.collected && visible(c.x, c.y)).map((c) => ({ x: c.x, y: c.y })),
      visibleSentinels: s.sentinels.map(bgSentinelPos).filter((p) => visible(p.x, p.y)).map((p) => ({ x: p.x, y: p.y })),
      visibleExit: visible(s.exit.x, s.exit.y) ? { ...s.exit } : null,
    };
  },

  getOutcome(s): Outcome | null {
    if (!s.finished) return null;
    const score = teamScore(s);
    const crystals = crystalsCollected(s);
    const timeLeftSec = Math.max(0, Math.floor((s.durationMs - Math.max(0, s.clock)) / 1000));
    const stats = {
      livesLost: s.livesLost,
      crystals,
      crystalsTotal: s.crystals.length,
      timeLeftSec,
      moves: s.moves,
      pings: s.pingsPlaced,
    };
    const scores = { [s.walkerId]: score, [s.guideId]: score };
    if (s.forfeitedBy) {
      return {
        relation: "coop",
        success: false,
        scores,
        reason: "Abandon",
        highlights: [],
        forfeitedBy: s.forfeitedBy,
        stats,
      };
    }
    const highlights: string[] = [];
    if (s.success) {
      highlights.push(`Sortie atteinte avec ${timeLeftSec} s d'avance`);
      if (s.livesLost === 0) highlights.push("Aucune vie perdue !");
    }
    highlights.push(`${crystals}/${s.crystals.length} cristaux récupérés`);
    if (s.pingsPlaced > 0) highlights.push(`${s.names[s.guideId] ?? "Le Guide"} a placé ${s.pingsPlaced} repère(s)`);
    highlights.push(`${s.names[s.walkerId] ?? "L'Explorateur"} a fait ${s.moves} pas`);
    const reason =
      s.endReason === "exit"
        ? "Tous les cristaux récupérés, sortie atteinte"
        : s.endReason === "lives"
          ? "Plus aucune vie"
          : "Temps écoulé";
    return { relation: "coop", success: s.success, scores, reason, highlights, stats };
  },

  forfeit(state, playerId) {
    const s = clone(state);
    s.finished = true;
    s.success = false;
    s.endReason = "forfeit";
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
