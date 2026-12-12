import { describe, expect, it } from "vitest";
import { listGames, computeRewards, levelFromXp } from "./index";

const seats = [
  { playerId: "a", seat: 0, role: "", displayName: "A" },
  { playerId: "b", seat: 1, role: "", displayName: "B" },
];

describe("game registry contract", () => {
  for (const g of listGames()) {
    describe(g.manifest.id, () => {
      it("has a coherent manifest", () => {
        const m = g.manifest;
        expect(m.id).toMatch(/^[a-z0-9-]+$/);
        expect(m.rules.length).toBeGreaterThan(0);
        expect(m.durationMinutes[0]).toBeLessThanOrEqual(m.durationMinutes[1]);
        expect(g.configSchema.safeParse(g.defaultConfig).success).toBe(true);
        if (m.timing === "realtime") expect(typeof g.tick).toBe("function");
      });

      it("state and views are JSON serializable (persistence & transport)", () => {
        const roles = g.manifest.roles.map((r) => r.id);
        const s = g.setup({
          seats: seats.map((st, i) => ({ ...st, role: roles[i] ?? "player" })),
          seed: 123,
          config: g.defaultConfig,
          now: 0,
        });
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        for (const p of ["a", "b"]) {
          const v = g.getView(s, p);
          expect(JSON.parse(JSON.stringify(v))).toEqual(v);
          // The rng seed/state must never be exposed to clients.
          expect(Object.keys(v as object)).not.toContain("rng");
        }
        expect(g.getOutcome(s)).toBeNull();
      });

      it("forfeit produces a final outcome with the forfeiting player", () => {
        const roles = g.manifest.roles.map((r) => r.id);
        const s = g.setup({ seats: seats.map((st, i) => ({ ...st, role: roles[i] ?? "player" })), seed: 1, config: g.defaultConfig, now: 0 });
        const o = g.getOutcome(g.forfeit(s, "a", { now: 1 }));
        expect(o?.forfeitedBy).toBe("a");
        const rewards = computeRewards(g.manifest, o!);
        expect(rewards.players.find((p) => p.playerId === "a")?.xp).toBe(0);
      });
    });
  }

  it("levels grow with xp", () => {
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    expect(levelFromXp(250).level).toBe(3);
  });
});
