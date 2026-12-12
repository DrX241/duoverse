import { describe, expect, it } from "vitest";
import { hiddenOrders, type HOAction, type HOOrder, type HOState } from "./index";

const seats = [
  { playerId: "a", seat: 0, role: "player", displayName: "Alice" },
  { playerId: "b", seat: 1, role: "player", displayName: "Bob" },
];

function setup(seed = 42, config = hiddenOrders.defaultConfig): HOState {
  return hiddenOrders.setup({ seats, seed, config, now: 0 });
}

/** Empty board (no obstacles), units placed explicitly. Unlisted units are dead. */
function arena(placements: Record<string, [number, number]>, base = setup()): HOState {
  const s: HOState = JSON.parse(JSON.stringify(base));
  s.obstacles = [];
  for (const u of s.units) {
    const p = placements[u.id];
    if (p) {
      u.x = p[0];
      u.y = p[1];
    } else {
      u.alive = false;
      u.hp = 0;
      u.x = -10;
      u.y = -10;
    }
  }
  return s;
}

function submit(s: HOState, playerId: string, orders: HOOrder[], round = s.round) {
  const action: HOAction = { type: "submit", round, orders };
  expect(hiddenOrders.actionSchema.safeParse(action).success).toBe(true);
  return hiddenOrders.applyAction(s, playerId, action, { now: 0 });
}

function ok(r: ReturnType<typeof submit>): HOState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function round(s: HOState, a: HOOrder[], b: HOOrder[]): HOState {
  return ok(submit(ok(submit(s, "a", a)), "b", b));
}

/** Default setup without obstacles (so test paths are always legal). */
function clean(seed = 42, config = hiddenOrders.defaultConfig): HOState {
  return { ...setup(seed, config), obstacles: [] };
}

const unit = (s: HOState, id: string) => s.units.find((u) => u.id === id)!;

describe("Ordres secrets", () => {
  it("sets up a symmetric board", () => {
    for (const seed of [1, 2, 3, 42, 999]) {
      const s = setup(seed);
      expect(s.w).toBe(7);
      expect(s.obstacles.length).toBe(4);
      const m = ([x, y]: [number, number]) => `${6 - x},${6 - y}`;
      const obs = new Set(s.obstacles.map(([x, y]) => `${x},${y}`));
      for (const o of s.obstacles) expect(obs.has(m(o))).toBe(true);
      expect(s.relics).toEqual([
        [1, 3],
        [3, 3],
        [5, 3],
      ]);
      for (const r of s.relics) expect(obs.has(`${r[0]},${r[1]}`)).toBe(false);
      for (const u of s.units.filter((u) => u.seat === 0)) {
        expect(u.y).toBe(6);
        const twin = unit(s, u.id.replace("0-", "1-"));
        expect([twin.x, twin.y]).toEqual([6 - u.x, 6 - u.y]);
        expect(twin.hp).toBe(u.hp);
        expect(obs.has(`${u.x},${u.y}`)).toBe(false);
      }
      expect(unit(s, "0-knight").hp).toBe(3);
      expect(unit(s, "0-archer").hp).toBe(2);
      expect(unit(s, "0-scout").hp).toBe(2);
    }
  });

  it("rejects illegal orders", () => {
    const s = arena({ "0-knight": [3, 5], "0-archer": [1, 6], "0-scout": [5, 6], "1-knight": [3, 0] });
    // Opponent's unit.
    expect(submit(s, "a", [{ unitId: "1-knight", kind: "hold" }]).ok).toBe(false);
    // Too long path (knight moves 1).
    expect(submit(s, "a", [{ unitId: "0-knight", kind: "move", path: [[3, 4], [3, 3]] }]).ok).toBe(false);
    // Scout can move 2 but steps must be adjacent.
    expect(submit(s, "a", [{ unitId: "0-scout", kind: "move", path: [[5, 5], [5, 4]] }]).ok).toBe(true);
    expect(submit(s, "a", [{ unitId: "0-scout", kind: "move", path: [[5, 4]] }]).ok).toBe(false);
    // Out of bounds.
    expect(submit(s, "a", [{ unitId: "0-archer", kind: "move", path: [[1, 7]] }]).ok).toBe(false);
    // Into an obstacle.
    const withObs = { ...s, obstacles: [[3, 4]] as [number, number][] };
    expect(submit(withObs, "a", [{ unitId: "0-knight", kind: "move", path: [[3, 4]] }]).ok).toBe(false);
    // Melee out of range / diagonal.
    expect(submit(s, "a", [{ unitId: "0-knight", kind: "attack", target: [3, 3] }]).ok).toBe(false);
    expect(submit(s, "a", [{ unitId: "0-knight", kind: "attack", target: [4, 4] }]).ok).toBe(false);
    expect(submit(s, "a", [{ unitId: "0-knight", kind: "attack", target: [3, 4] }]).ok).toBe(true);
    // Archer range 3.
    expect(submit(s, "a", [{ unitId: "0-archer", kind: "attack", target: [1, 3] }]).ok).toBe(true);
    expect(submit(s, "a", [{ unitId: "0-archer", kind: "attack", target: [1, 2] }]).ok).toBe(false);
    // Archer line blocked by an obstacle.
    const blocked = { ...s, obstacles: [[1, 5]] as [number, number][] };
    expect(submit(blocked, "a", [{ unitId: "0-archer", kind: "attack", target: [1, 4] }]).ok).toBe(false);
    // Stale / future round.
    expect(submit(s, "a", [{ unitId: "0-knight", kind: "hold" }], 0).ok).toBe(false);
    expect(submit(s, "a", [{ unitId: "0-knight", kind: "hold" }], 2).ok).toBe(false);
    // Duplicate unit orders.
    expect(
      submit(s, "a", [
        { unitId: "0-knight", kind: "hold" },
        { unitId: "0-knight", kind: "defend" },
      ]).ok,
    ).toBe(false);
    // Dead unit.
    expect(submit(s, "b", [{ unitId: "1-archer", kind: "hold" }]).ok).toBe(false);
    // Unknown player.
    expect(submit(s, "z", []).ok).toBe(false);
  });

  it("rejects a stale submission after the round resolved", () => {
    let s = setup();
    s = round(s, [], []);
    expect(s.round).toBe(2);
    expect(submit(s, "a", [], 1).ok).toBe(false);
  });

  it("resolves only when both players submitted, and allows overwriting meanwhile", () => {
    let s = setup();
    s = ok(submit(s, "a", [{ unitId: "0-knight", kind: "move", path: [[3, 5]] }]));
    expect(s.round).toBe(1);
    expect(unit(s, "0-knight").y).toBe(6);
    expect(s.history.length).toBe(0);
    s = ok(submit(s, "a", [{ unitId: "0-knight", kind: "defend" }]));
    expect(s.pending[0]!.find((o) => o.unitId === "0-knight")!.kind).toBe("defend");
    const r = submit(s, "b", []);
    s = ok(r);
    expect(s.round).toBe(2);
    expect(s.history.length).toBe(1);
    expect(s.lastResolution!.round).toBe(1);
    expect(unit(s, "0-knight").y).toBe(6);
    expect(r.ok && r.events!.some((e) => e.type === "round-resolved")).toBe(true);
    expect(s.pending).toEqual([null, null]);
  });

  it("never leaks the opponent's pending orders in the view", () => {
    let s = clean();
    s = ok(
      submit(s, "a", [
        { unitId: "0-scout", kind: "move", path: [[5, 5], [5, 4]] },
        { unitId: "0-knight", kind: "defend" },
      ]),
    );
    const bView = hiddenOrders.getView(s, "b");
    const json = JSON.stringify(bView);
    expect(json).not.toContain("defend");
    expect(json).not.toContain("[5,4]");
    expect(json).not.toContain('"move"');
    expect(json).not.toContain("rng");
    expect(bView.myOrders).toBeNull();
    expect(bView.players.find((p) => p.id === "a")!.submitted).toBe(true);
    expect(bView.players.find((p) => p.id === "b")!.submitted).toBe(false);
    const aView = hiddenOrders.getView(s, "a");
    expect(aView.myOrders!.some((o) => o.kind === "defend")).toBe(true);
    // After b submits too, view of a must not contain b's orders before resolution — they resolve
    // immediately, so the orders appear only in the revealed history.
    const s2 = ok(submit(s, "b", [{ unitId: "1-knight", kind: "defend" }]));
    expect(hiddenOrders.getView(s2, "a").history[0].orders[1].some((o) => o.kind === "defend")).toBe(true);
    // b submits next round first: a must not see it.
    const s3 = ok(submit(s2, "b", [{ unitId: "1-scout", kind: "move", path: [[1, 1]] }]));
    const aJson = JSON.stringify({ ...hiddenOrders.getView(s3, "a"), history: [], lastResolution: null });
    expect(aJson).not.toContain("[1,1]");
    expect(aJson).not.toContain('"move"');
  });

  it("bumps two units entering the same cell", () => {
    let s = arena({ "0-knight": [3, 4], "1-knight": [3, 2], "0-archer": [0, 6], "1-archer": [6, 0] });
    s = round(s, [{ unitId: "0-knight", kind: "move", path: [[3, 3]] }], [{ unitId: "1-knight", kind: "move", path: [[3, 3]] }]);
    expect([unit(s, "0-knight").x, unit(s, "0-knight").y]).toEqual([3, 4]);
    expect([unit(s, "1-knight").x, unit(s, "1-knight").y]).toEqual([3, 2]);
    expect(s.lastResolution!.moves.every((m) => m.result === "bump")).toBe(true);
    expect(s.scores).toEqual([0, 0]);
  });

  it("prevents swapping and blocks entering an occupied cell", () => {
    let s = arena({ "0-knight": [3, 4], "1-knight": [3, 3], "0-archer": [0, 6], "1-archer": [6, 0] });
    s = round(s, [{ unitId: "0-knight", kind: "move", path: [[3, 3]] }], [{ unitId: "1-knight", kind: "move", path: [[3, 4]] }]);
    expect(unit(s, "0-knight").y).toBe(4);
    expect(unit(s, "1-knight").y).toBe(3);
    // Stationary occupant blocks.
    s = round(s, [{ unitId: "0-knight", kind: "move", path: [[3, 3]] }], [{ unitId: "1-knight", kind: "hold" }]);
    expect(unit(s, "0-knight").y).toBe(4);
    expect(s.lastResolution!.moves[0].result).toBe("blocked");
    // Following a unit that leaves is allowed.
    s = round(s, [{ unitId: "0-knight", kind: "move", path: [[3, 3]] }], [{ unitId: "1-knight", kind: "move", path: [[2, 3]] }]);
    expect(unit(s, "0-knight").y).toBe(3);
    expect(unit(s, "1-knight").x).toBe(2);
  });

  it("lets a unit dodge an attack aimed at the cell it left", () => {
    let s = arena({ "0-knight": [3, 4], "1-scout": [3, 3], "0-archer": [0, 6], "1-archer": [6, 0] });
    s = round(s, [{ unitId: "0-knight", kind: "attack", target: [3, 3] }], [{ unitId: "1-scout", kind: "move", path: [[4, 3], [5, 3]] }]);
    expect(unit(s, "1-scout").hp).toBe(2);
    expect(s.lastResolution!.attacks[0].result).toBe("miss");
    expect(s.scores[1]).toBe(1); // scout reached relic (5,3)
  });

  it("hits a unit that moves into the attacked cell", () => {
    let s = arena({ "0-knight": [3, 4], "1-scout": [4, 3], "0-archer": [0, 6], "1-archer": [6, 0] });
    s = round(s, [{ unitId: "0-knight", kind: "attack", target: [3, 3] }], [{ unitId: "1-scout", kind: "move", path: [[3, 3]] }]);
    expect(unit(s, "1-scout").alive).toBe(false);
    expect(unit(s, "0-knight").kills).toBe(1);
    expect(s.lastResolution!.deaths[0].unitId).toBe("1-scout");
    expect(s.scores[1]).toBe(0);
  });

  it("defend reduces damage by 1", () => {
    let s = arena({ "0-knight": [3, 4], "1-knight": [3, 3], "0-archer": [0, 6], "1-archer": [6, 0] });
    s = round(s, [{ unitId: "0-knight", kind: "attack", target: [3, 3] }], [{ unitId: "1-knight", kind: "defend" }]);
    expect(unit(s, "1-knight").hp).toBe(2);
    expect(s.lastResolution!.attacks[0].result).toBe("defended");
    // Archer (1 dmg) against a defender deals 0.
    s = arena({ "0-archer": [3, 6], "1-knight": [3, 3], "0-knight": [0, 6], "1-archer": [6, 0] });
    s = round(s, [{ unitId: "0-archer", kind: "attack", target: [3, 3] }], [{ unitId: "1-knight", kind: "defend" }]);
    expect(unit(s, "1-knight").hp).toBe(3);
  });

  it("arrows stop at the first unit in line", () => {
    let s = arena({ "0-archer": [3, 6], "0-knight": [3, 5], "1-knight": [3, 3], "1-archer": [6, 0] });
    s = round(s, [{ unitId: "0-archer", kind: "attack", target: [3, 3] }], []);
    expect(unit(s, "1-knight").hp).toBe(3);
    expect(s.lastResolution!.attacks[0].result).toBe("blocked");
  });

  it("scores relics held by a single player's unit", () => {
    let s = arena({ "0-knight": [3, 4], "0-scout": [1, 5], "1-knight": [5, 2], "1-archer": [6, 0] });
    s = round(
      s,
      [
        { unitId: "0-knight", kind: "move", path: [[3, 3]] },
        { unitId: "0-scout", kind: "move", path: [[1, 4], [1, 3]] },
      ],
      [{ unitId: "1-knight", kind: "move", path: [[5, 3]] }],
    );
    expect(s.scores).toEqual([2, 1]);
    expect(s.lastResolution!.points.length).toBe(3);
    s = round(s, [], []);
    expect(s.scores).toEqual([4, 2]);
  });

  it("wins by reaching the target score", () => {
    let s = arena(
      { "0-knight": [3, 3], "0-scout": [1, 3], "1-knight": [6, 0] },
      setup(42, { targetScore: 4, maxRounds: 12 }),
    );
    s = round(s, [], []);
    expect(s.finished).toBe(false);
    s = round(s, [], []);
    expect(s.finished).toBe(true);
    const o = hiddenOrders.getOutcome(s)!;
    expect(o.winnerId).toBe("a");
    expect(o.scores).toEqual({ a: 4, b: 0 });
    expect(o.relation).toBe("versus");
    expect(hiddenOrders.awaiting!(s)).toEqual([]);
    expect(hiddenOrders.applyAction(s, "a", { type: "submit", round: s.round, orders: [] }, { now: 0 }).ok).toBe(false);
  });

  it("draws when both reach the target with equal scores", () => {
    let s = arena({ "0-knight": [3, 3], "1-knight": [1, 3] }, setup(42, { targetScore: 2, maxRounds: 12 }));
    s = round(s, [], []);
    s = round(s, [], []);
    expect(s.finished).toBe(true);
    expect(hiddenOrders.getOutcome(s)!.winnerId).toBeNull();
  });

  it("wins by elimination", () => {
    let s = arena({ "0-knight": [3, 4], "1-scout": [3, 3], "0-archer": [0, 6] });
    s = round(s, [{ unitId: "0-knight", kind: "attack", target: [3, 3] }], [{ unitId: "1-scout", kind: "attack", target: [3, 4] }]);
    expect(s.finished).toBe(true);
    expect(unit(s, "0-knight").hp).toBe(2); // simultaneous: the scout still hits
    const o = hiddenOrders.getOutcome(s)!;
    expect(o.winnerId).toBe("a");
    expect(o.reason).toContain("anéantie");
    expect(o.stats.killsA).toBe(1);
    expect(o.highlights.some((h) => h.includes("Chevalier de Alice a éliminé 1"))).toBe(true);
  });

  it("ends after maxRounds with the best score, or a draw", () => {
    let s = arena({ "0-knight": [3, 3], "1-knight": [6, 0] }, setup(42, { targetScore: 50, maxRounds: 3 }));
    for (let i = 0; i < 3; i++) s = round(s, [], []);
    expect(s.finished).toBe(true);
    expect(s.history.length).toBe(3);
    const o = hiddenOrders.getOutcome(s)!;
    expect(o.winnerId).toBe("a");
    expect(o.stats.rounds).toBe(3);

    let d = setup(42, { targetScore: 50, maxRounds: 2 });
    d = round(d, [], []);
    d = round(d, [], []);
    expect(d.finished).toBe(true);
    expect(hiddenOrders.getOutcome(d)!.winnerId).toBeNull();
  });

  it("handles forfeit", () => {
    let s = setup();
    s = ok(submit(s, "a", []));
    s = hiddenOrders.forfeit(s, "a", { now: 0 });
    const o = hiddenOrders.getOutcome(s)!;
    expect(o.winnerId).toBe("b");
    expect(o.forfeitedBy).toBe("a");
    expect(hiddenOrders.awaiting!(s)).toEqual([]);
  });

  it("awaiting lists players who have not submitted", () => {
    let s = setup();
    expect(hiddenOrders.awaiting!(s).sort()).toEqual(["a", "b"]);
    s = ok(submit(s, "b", []));
    expect(hiddenOrders.awaiting!(s)).toEqual(["a"]);
    s = ok(submit(s, "a", []));
    expect(hiddenOrders.awaiting!(s).sort()).toEqual(["a", "b"]);
  });

  it("is deterministic", () => {
    const play = () => {
      let s = clean(7);
      s = round(
        s,
        [
          { unitId: "0-scout", kind: "move", path: [[5, 5], [5, 4]] },
          { unitId: "0-knight", kind: "move", path: [[3, 5]] },
        ],
        [
          { unitId: "1-scout", kind: "move", path: [[1, 1], [1, 2]] },
          { unitId: "1-knight", kind: "move", path: [[3, 1]] },
        ],
      );
      s = round(s, [{ unitId: "0-archer", kind: "defend" }], [{ unitId: "1-archer", kind: "hold" }]);
      return s;
    };
    expect(play()).toEqual(play());
    expect(setup(123)).toEqual(setup(123));
  });
});
