import { describe, expect, it } from "vitest";
import {
  blindAndGuide,
  bgBfs,
  bgSentinelPos,
  type BGDir,
  type BGGuideView,
  type BGPoint,
  type BGState,
  type BGWalkerView,
} from "./index";

const seats = [
  { playerId: "w", seat: 0, role: "walker", displayName: "Wanda" },
  { playerId: "g", seat: 1, role: "guide", displayName: "Gus" },
];

function setup(seed = 42, durationSec = 300): BGState {
  return blindAndGuide.setup({ seats, seed, config: { durationSec, crystals: 3, sentinels: 3 }, now: 0 });
}

function run(s: BGState, fromMs: number, toMs: number, step = 250) {
  let now = fromMs;
  while (now < toMs) {
    now += step;
    s = blindAndGuide.tick!(s, { now }).state;
  }
  return { s, now };
}

/** Static walkability: shifting walls are considered closed. */
const staticFloor = (s: BGState) => (x: number, y: number) => s.grid[y * s.w + x] === 0;

/** Shortest path (static floor only) as a list of directions. */
function pathDirs(s: BGState, from: BGPoint, to: BGPoint): BGDir[] {
  const dist = bgBfs(s.w, s.h, staticFloor(s), to); // distances to target
  if (dist[from.y * s.w + from.x] < 0) throw new Error("unreachable");
  const dirs: BGDir[] = [];
  let cur = from;
  const moves: [BGDir, number, number][] = [
    ["up", 0, -1],
    ["down", 0, 1],
    ["left", -1, 0],
    ["right", 1, 0],
  ];
  while (cur.x !== to.x || cur.y !== to.y) {
    const d = dist[cur.y * s.w + cur.x];
    const next = moves.find(([, dx, dy]) => {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      return nx >= 0 && ny >= 0 && nx < s.w && ny < s.h && dist[ny * s.w + nx] === d - 1;
    })!;
    dirs.push(next[0]);
    cur = { x: cur.x + next[1], y: cur.y + next[2] };
  }
  return dirs;
}

describe("Blind & Guide", () => {
  it("assigns roles from seats, with a deterministic fallback", () => {
    const s = setup();
    expect(s.walkerId).toBe("w");
    expect(s.guideId).toBe("g");
    const swapped = blindAndGuide.setup({
      seats: [
        { playerId: "a", seat: 0, role: "guide", displayName: "A" },
        { playerId: "b", seat: 1, role: "walker", displayName: "B" },
      ],
      seed: 1,
      config: blindAndGuide.defaultConfig,
      now: 0,
    });
    expect(swapped.walkerId).toBe("b");
    const dup = blindAndGuide.setup({
      seats: [
        { playerId: "b", seat: 1, role: "guide", displayName: "B" },
        { playerId: "a", seat: 0, role: "guide", displayName: "A" },
      ],
      seed: 1,
      config: blindAndGuide.defaultConfig,
      now: 0,
    });
    expect(dup.walkerId).toBe("a");
    expect(dup.guideId).toBe("b");
  });

  it("generates solvable mazes (shifting walls closed) with crystals, sentinels and a countdown", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = setup(seed);
      expect(s.clock).toBe(-3000);
      expect(s.crystals).toHaveLength(3);
      expect(s.sentinels.length).toBeGreaterThanOrEqual(2);
      expect(s.shifting.length).toBeGreaterThan(0);
      const dist = bgBfs(s.w, s.h, staticFloor(s), s.start);
      for (const c of s.crystals) expect(dist[c.y * s.w + c.x]).toBeGreaterThan(0);
      expect(dist[s.exit.y * s.w + s.exit.x]).toBeGreaterThan(0);
      // Sentinels never patrol on start, crystals or exit (checkpoints stay safe).
      for (const sn of s.sentinels)
        for (const p of sn.path) {
          expect(s.grid[p.y * s.w + p.x]).toBe(0);
          expect(p.x === s.start.x && p.y === s.start.y).toBe(false);
          expect(p.x === s.exit.x && p.y === s.exit.y).toBe(false);
          expect(s.crystals.some((c) => c.x === p.x && c.y === p.y)).toBe(false);
        }
      // Shifting walls are walls in the static grid (pure shortcuts).
      for (const sw of s.shifting) expect(s.grid[sw.y * s.w + sw.x]).toBe(1);
    }
  });

  it("is deterministic for the same seed", () => {
    expect(setup(7)).toEqual(setup(7));
    expect(setup(7).grid).not.toEqual(setup(8).grid);
    const play = () => run(setup(9), 0, 30000).s;
    expect(play()).toEqual(play());
  });

  it("walker view does not leak anything outside the vision radius", () => {
    for (const seed of [3, 11, 42]) {
      let s = run(setup(seed), 0, 4000).s;
      // Move the walker somewhere in the middle of the maze.
      s = { ...s, walker: { x: 7, y: 5 }, grid: s.grid.map((v, i) => (i === 5 * s.w + 7 ? 0 : v)) };
      const v = blindAndGuide.getView(s, "w") as BGWalkerView;
      expect(v.role).toBe("walker");
      for (let y = 0; y < s.h; y++)
        for (let x = 0; x < s.w; x++) {
          const inside = Math.max(Math.abs(x - 7), Math.abs(y - 5)) <= 2;
          const cell = v.cells[y * s.w + x];
          if (inside) expect(cell === 0 || cell === 1).toBe(true);
          else expect(cell).toBeNull();
        }
      for (const p of [...v.visibleCrystals, ...v.visibleSentinels, ...(v.visibleExit ? [v.visibleExit] : [])])
        expect(Math.max(Math.abs(p.x - 7), Math.abs(p.y - 5))).toBeLessThanOrEqual(2);
      const json = JSON.stringify(v);
      for (const forbidden of ['"grid"', '"rng"', '"path"', '"sentinels"', '"crystals"', '"exit"', '"shifting"', '"checkpoint"', '"guideId"'])
        expect(json).not.toContain(forbidden);
      expect(Object.keys(v).sort()).toEqual(
        [
          "role", "w", "h", "clock", "durationMs", "countdownMs", "paused", "lives", "crystalsCollected", "crystalsTotal",
          "exitOpen", "pings", "finished", "success", "radius", "walker", "cells", "visibleCrystals", "visibleSentinels", "visibleExit",
        ].sort(),
      );
      // Objects outside the radius are absent.
      const far = (p: BGPoint) => Math.max(Math.abs(p.x - 7), Math.abs(p.y - 5)) > 2;
      for (const c of s.crystals.filter(far)) expect(v.visibleCrystals).not.toContainEqual({ x: c.x, y: c.y });
      for (const p of s.sentinels.map(bgSentinelPos).filter(far)) expect(v.visibleSentinels).not.toContainEqual(p);
      if (far(s.exit)) expect(v.visibleExit).toBeNull();
    }
  });

  it("guide view shows the full map", () => {
    const s = setup();
    const v = blindAndGuide.getView(s, "g") as BGGuideView;
    expect(v.role).toBe("guide");
    expect(v.cells.every((c) => c === 0 || c === 1)).toBe(true);
    expect(v.crystals).toHaveLength(3);
    expect(v.sentinels).toHaveLength(s.sentinels.length);
    expect(v.exit).toEqual(s.exit);
    expect(v.shifting).toHaveLength(s.shifting.length);
    expect(v.nextShiftAt).toBe(6000);
    expect(JSON.stringify(v)).not.toContain('"rng"');
  });

  it("guide cannot move, walker cannot ping, pings are limited and expire", () => {
    let s = run(setup(), 0, 3500).s;
    const r1 = blindAndGuide.applyAction(s, "g", { type: "move", dir: "right" }, { now: 3500 });
    expect(r1.ok).toBe(false);
    const r2 = blindAndGuide.applyAction(s, "w", { type: "ping", x: 3, y: 3, kind: "go" }, { now: 3500 });
    expect(r2.ok).toBe(false);
    expect(blindAndGuide.applyAction(s, "w", { type: "clearPings" }, { now: 3500 }).ok).toBe(false);
    expect(blindAndGuide.applyAction(s, "g", { type: "ping", x: 99, y: 3, kind: "go" }, { now: 3500 }).ok).toBe(false);
    for (let i = 0; i < 4; i++) {
      const r = blindAndGuide.applyAction(s, "g", { type: "ping", x: i, y: 1, kind: "danger" }, { now: 3500 });
      expect(r.ok).toBe(true);
      if (r.ok) s = r.state;
    }
    expect(s.pings).toHaveLength(3);
    expect(s.pings.map((p) => p.x)).toEqual([1, 2, 3]);
    expect((blindAndGuide.getView(s, "w") as BGWalkerView).pings).toHaveLength(3);
    s = run(s, 3500, 3500 + 8500).s;
    expect(s.pings).toHaveLength(0);
    const r3 = blindAndGuide.applyAction(s, "g", { type: "ping", x: 2, y: 2, kind: "crystal" }, { now: 12000 });
    expect(r3.ok).toBe(true);
    if (r3.ok) {
      const cleared = blindAndGuide.applyAction(r3.state, "g", { type: "clearPings" }, { now: 12000 });
      expect(cleared.ok && cleared.state.pings.length).toBe(0);
    }
  });

  it("blocks moves during countdown, into walls, and when too fast", () => {
    let s = setup();
    const dirs = pathDirs(s, s.start, s.exit);
    expect(blindAndGuide.applyAction(s, "w", { type: "move", dir: dirs[0] }, { now: 0 }).ok).toBe(false);
    s = run(s, 0, 3500).s;
    // (1,1) has walls at (0,1) and (1,0).
    expect(blindAndGuide.applyAction(s, "w", { type: "move", dir: "left" }, { now: 3500 }).ok).toBe(false);
    expect(blindAndGuide.applyAction(s, "w", { type: "move", dir: "up" }, { now: 3500 }).ok).toBe(false);
    const r = blindAndGuide.applyAction(s, "w", { type: "move", dir: dirs[0] }, { now: 3500 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const tooFast = blindAndGuide.applyAction(r.state, "w", { type: "move", dir: dirs[1] }, { now: 3550 });
    expect(tooFast.ok).toBe(false);
    if (!tooFast.ok) expect(tooFast.error).toMatch(/rapide/);
    expect(blindAndGuide.applyAction(r.state, "w", { type: "move", dir: dirs[1] }, { now: 3650 }).ok).toBe(true);
  });

  it("collecting every crystal then reaching the exit wins", () => {
    let s: BGState = { ...run(setup(5), 0, 3250).s, sentinels: [] };
    let now = 3250;
    let lastCrystalAt: BGPoint | null = null;
    const step = (dir: BGDir) => {
      now += 150;
      s = blindAndGuide.tick!(s, { now }).state;
      const r = blindAndGuide.applyAction(s, "w", { type: "move", dir }, { now });
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      if (r.events?.some((e) => e.type === "crystal")) lastCrystalAt = { ...s.walker };
    };
    expect(blindAndGuide.getView(s, "g").exitOpen).toBe(false);
    // Visit crystals in order, then the exit.
    for (const c of [...s.crystals]) for (const d of pathDirs(s, s.walker, c)) step(d);
    expect(s.crystals.every((c) => c.collected)).toBe(true);
    expect(blindAndGuide.getView(s, "w").exitOpen).toBe(true);
    expect(s.checkpoint).toEqual(lastCrystalAt);
    for (const d of pathDirs(s, s.walker, s.exit)) step(d);
    expect(s.finished).toBe(true);
    const o = blindAndGuide.getOutcome(s)!;
    expect(o.relation).toBe("coop");
    expect(o.success).toBe(true);
    expect(o.scores.w).toBe(o.scores.g);
    expect(o.scores.w).toBeGreaterThan(3 * 50 + 3 * 30);
    expect(o.stats.livesLost).toBe(0);
    expect(o.stats.crystals).toBe(3);
    expect(o.stats.timeLeftSec).toBeGreaterThan(200);
    expect(o.highlights).toContain("Aucune vie perdue !");
  });

  it("does not finish on the exit while crystals remain", () => {
    let s: BGState = { ...run(setup(5), 0, 3250).s, sentinels: [] };
    s = { ...s, crystals: s.crystals.map((c) => ({ ...c })) };
    let now = 3250;
    for (const d of pathDirs(s, s.walker, s.exit)) {
      now += 150;
      s = blindAndGuide.tick!(s, { now }).state;
      const r = blindAndGuide.applyAction(s, "w", { type: "move", dir: d }, { now });
      if (r.ok) s = r.state;
    }
    if (s.crystals.every((c) => c.collected)) return; // path happened to cross all crystals
    expect(s.walker).toEqual(s.exit);
    expect(s.finished).toBe(false);
  });

  it("sentinel collision costs a life and sends the walker back to the checkpoint", () => {
    let s = run(setup(), 0, 3250).s;
    const first = pathDirs(s, s.start, s.exit)[0];
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[first];
    const n = { x: s.start.x + d[0], y: s.start.y + d[1] };
    // A static sentinel right next to the walker: walking into it costs a life.
    s = { ...s, sentinels: [{ id: 1, path: [n], i: 0, step: 1 }] };
    const r = blindAndGuide.applyAction(s, "w", { type: "move", dir: first }, { now: 3250 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.lives).toBe(2);
    expect(r.state.walker).toEqual(s.start);
    expect(r.events?.some((e) => e.type === "hit")).toBe(true);

    // A patrolling sentinel moving onto the walker also costs a life.
    let s2: BGState = { ...r.state, sentinels: [{ id: 1, path: [n, s.start], i: 0, step: 1 }] };
    s2 = run(s2, 3250, 3250 + 1000).s;
    expect(s2.lives).toBe(1);
    expect(s2.livesLost).toBe(2);
  });

  it("losing every life is a defeat", () => {
    let s = run(setup(), 0, 3250).s;
    s = { ...s, lives: 1, sentinels: [{ id: 1, path: [{ x: 9, y: 9 }, s.walker], i: 0, step: 1 }] };
    s = run(s, 3250, 4500).s;
    expect(s.finished).toBe(true);
    const o = blindAndGuide.getOutcome(s)!;
    expect(o.success).toBe(false);
    expect(o.reason).toBe("Plus aucune vie");
  });

  it("times out as a defeat", () => {
    const { s } = run(setup(42, 60), 0, 64000);
    expect(s.finished).toBe(true);
    const o = blindAndGuide.getOutcome(s)!;
    expect(o.success).toBe(false);
    expect(o.reason).toBe("Temps écoulé");
    expect(o.stats.timeLeftSec).toBe(0);
    expect(o.scores.w).toBe(o.scores.g);
  });

  it("shifting walls toggle on the clock and never close on the walker", () => {
    let s = run(setup(), 0, 3000).s;
    const before = s.shifting.map((sw) => sw.open);
    const sw0 = s.shifting[0];
    // Put the walker inside an open shifting wall: it must stay open.
    s = { ...s, shifting: s.shifting.map((sw, i) => (i === 0 ? { ...sw, open: true } : sw)), walker: { x: sw0.x, y: sw0.y } };
    s = run(s, 3000, 3000 + 6250).s;
    expect(s.shifting[0].open).toBe(true);
    for (let i = 1; i < s.shifting.length; i++) expect(s.shifting[i].open).toBe(!before[i]);
    expect(s.nextShiftAt).toBe(12000);
  });

  it("does not advance the clock while paused", () => {
    let s = run(setup(), 0, 4000).s;
    const clock = s.clock;
    s = blindAndGuide.pause!(s, { now: 4000 });
    s = run(s, 4000, 10000).s;
    expect(s.clock).toBe(clock);
    expect(blindAndGuide.applyAction(s, "w", { type: "move", dir: "down" }, { now: 10000 }).ok).toBe(false);
    s = blindAndGuide.resume!(s, { now: 10000 });
    s = run(s, 10000, 11000).s;
    expect(s.clock).toBe(clock + 1000);
  });

  it("forfeit ends the game as a failure", () => {
    const s = blindAndGuide.forfeit(setup(), "g", { now: 0 });
    const o = blindAndGuide.getOutcome(s)!;
    expect(o.relation).toBe("coop");
    expect(o.success).toBe(false);
    expect(o.forfeitedBy).toBe("g");
    expect(o.scores).toEqual({ w: 0, g: 0 });
    expect(blindAndGuide.applyAction(s, "w", { type: "move", dir: "down" }, { now: 0 }).ok).toBe(false);
  });

  it("rejects malformed actions through the schema", () => {
    expect(blindAndGuide.actionSchema.safeParse({ type: "move", dir: "diagonal" }).success).toBe(false);
    expect(blindAndGuide.actionSchema.safeParse({ type: "ping", x: 1, y: 1, kind: "boom" }).success).toBe(false);
    expect(blindAndGuide.actionSchema.safeParse({ type: "clearPings" }).success).toBe(true);
    expect(blindAndGuide.configSchema.safeParse(blindAndGuide.defaultConfig).success).toBe(true);
  });
});
