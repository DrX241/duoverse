import { describe, expect, it } from "vitest";
import { colorClash, ccScores, type CCState } from "./index";

const seats = [
  { playerId: "a", seat: 0, role: "player", displayName: "Alice" },
  { playerId: "b", seat: 1, role: "player", displayName: "Bob" },
];

function setup(seed = 42): CCState {
  return colorClash.setup({ seats, seed, config: { durationSec: 60 }, now: 0 });
}

function run(s: CCState, fromMs: number, toMs: number, step = 140) {
  let now = fromMs;
  while (now < toMs) {
    now += step;
    s = colorClash.tick!(s, { now }).state;
  }
  return { s, now };
}

describe("Choc des couleurs", () => {
  it("starts with each player owning their spawn cell and a countdown", () => {
    const s = setup();
    expect(ccScores(s)).toEqual([1, 1]);
    expect(s.clock).toBe(-3000);
  });

  it("does not move during countdown", () => {
    let s = setup();
    s = colorClash.applyAction(s, "a", { type: "dir", dir: "right" }, { now: 0 }).ok
      ? (colorClash.applyAction(s, "a", { type: "dir", dir: "right" }, { now: 0 }) as any).state
      : s;
    const { s: after } = run(s, 0, 2800);
    expect(after.players[0].x).toBe(1);
  });

  it("paints cells when moving and is server authoritative on walls", () => {
    let s = setup();
    const r = colorClash.applyAction(s, "a", { type: "dir", dir: "left" }, { now: 0 });
    expect(r.ok).toBe(true);
    if (r.ok) s = r.state;
    const { s: after } = run(s, 0, 5000);
    // Player A starts at x=1 and moves left once to x=0, then is stopped by the wall.
    expect(after.players[0].x).toBe(0);
    expect(after.cells[1 * after.w + 0]).toBe(0);
  });

  it("is deterministic for the same seed and inputs", () => {
    const play = () => {
      let s = setup(7);
      s = (colorClash.applyAction(s, "a", { type: "dir", dir: "right" }, { now: 0 }) as any).state;
      s = (colorClash.applyAction(s, "b", { type: "dir", dir: "up" }, { now: 0 }) as any).state;
      return run(s, 0, 20000).s;
    };
    expect(play()).toEqual(play());
  });

  it("finishes after the duration and designates the winner", () => {
    let s = setup();
    s = (colorClash.applyAction(s, "a", { type: "dir", dir: "right" }, { now: 0 }) as any).state;
    const { s: end } = run(s, 0, 70000);
    expect(end.finished).toBe(true);
    const outcome = colorClash.getOutcome(end)!;
    expect(outcome.relation).toBe("versus");
    expect(outcome.winnerId).toBe("a");
    expect(outcome.scores.a).toBeGreaterThan(outcome.scores.b);
  });

  it("does not advance the clock while paused", () => {
    let s = run(setup(), 0, 4000).s;
    const clock = s.clock;
    s = colorClash.pause!(s, { now: 4000 });
    s = run(s, 4000, 10000).s;
    expect(s.clock).toBe(clock);
    s = colorClash.resume!(s, { now: 10000 });
    s = run(s, 10000, 11000).s;
    expect(s.clock).toBeGreaterThan(clock);
  });

  it("forfeit ends the game with the other player as winner", () => {
    const s = colorClash.forfeit(setup(), "a", { now: 0 });
    const o = colorClash.getOutcome(s)!;
    expect(o.winnerId).toBe("b");
    expect(o.forfeitedBy).toBe("a");
  });

  it("keeps the wildcard secret until it triggers", () => {
    const s = setup();
    const v = colorClash.getView(s, "a");
    expect(v.wildcard.announced).toBe(false);
    expect(v.wildcard.kind).toBeNull();
    const later = run(s, 0, 3000 + 31000).s;
    expect(colorClash.getView(later, "a").wildcard.announced).toBe(true);
  });

  it("rejects malformed actions through the schema", () => {
    expect(colorClash.actionSchema.safeParse({ type: "dir", dir: "diagonal" }).success).toBe(false);
  });
});
