import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getGame } from "@duoverse/engine";
import { grantSessionRewards } from "../src/games/rewards";
import { Client, emitAck, pairedDuo, prisma, resetDb, sleep, startServer, waitForState, type TestServer } from "./helpers";

let srv: TestServer;
beforeAll(async () => {
  await resetDb();
  srv = await startServer({ RECONNECT_GRACE_MS: 1500 });
});
afterAll(async () => srv?.built.close());

async function lobby(a: Client, gameId: string, mode: string) {
  const r = await a.req("POST", "/api/sessions", { gameId, mode });
  expect(r.status).toBe(200);
  return r.data.sessionId as string;
}

describe("lobby & access control", () => {
  it("only duo members can join a session; the partner gets an invitation", async () => {
    const { a, b } = await pairedDuo(srv.url);
    const sessionId = await lobby(a, "hidden-orders", "duo-async");
    const notifs = (await b.req("GET", "/api/notifications")).data.notifications;
    expect(notifs[0].link).toBe(`/play/session/${sessionId}`);

    const eve = await new Client(srv.url).register("Eve");
    const se = await eve.connect();
    await expect(emitAck(se, "session:join", { sessionId })).rejects.toThrow(/ne participes pas/);
    eve.close();

    // Creating the same lobby again returns the existing one
    expect((await a.req("POST", "/api/sessions", { gameId: "hidden-orders", mode: "duo-async" })).data.sessionId).toBe(sessionId);
    a.close();
    b.close();
  });

  it("rejects unsupported modes and unknown games", async () => {
    const { a } = await pairedDuo(srv.url);
    expect((await a.req("POST", "/api/sessions", { gameId: "color-clash", mode: "duo-async" })).status).toBe(400);
    expect((await a.req("POST", "/api/sessions", { gameId: "nope", mode: "duo-async" })).status).toBe(404);
  });
});

describe("Ordres secrets — asynchronous, persisted, secret orders", () => {
  it("starts without both players online, hides pending orders, survives a server restart", async () => {
    const { a, b } = await pairedDuo(srv.url);
    const sessionId = await lobby(a, "hidden-orders", "duo-async");

    // A readies up and leaves. B comes later, readies up: the game starts with A offline.
    const sa = await a.connect();
    await emitAck(sa, "session:join", { sessionId });
    await emitAck(sa, "session:ready", { sessionId, ready: true });
    a.close();

    const sb = await b.connect();
    await emitAck(sb, "session:join", { sessionId });
    const started = waitForState(sb, (s) => s.status === "active");
    await emitAck(sb, "session:ready", { sessionId, ready: true });
    const snapB = await started;
    const round = snapB.view.round;
    expect(snapB.awaiting).toHaveLength(2);

    // B submits secret orders.
    const bSeat = snapB.view.me;
    const orders = [{ unitId: `${bSeat}-knight`, kind: "defend" }];
    await emitAck(sb, "session:action", { sessionId, clientActionId: "b-r1", action: { type: "submit", round, orders } });
    // Duplicate delivery of the same action is ignored (idempotent).
    const dup = await emitAck(sb, "session:action", { sessionId, clientActionId: "b-r1", action: { type: "submit", round, orders } });
    expect(dup.duplicate).toBe(true);
    b.close();

    // A was notified it's their turn.
    const notifsA = (await a.req("GET", "/api/notifications")).data.notifications;
    expect(notifsA.some((n: any) => n.type === "turn")).toBe(true);

    // Simulate a full server restart: the state must come back from PostgreSQL.
    await srv.built.close();
    srv = await startServer({ RECONNECT_GRACE_MS: 1500 });
    a.base = srv.url;
    b.base = srv.url;

    const sa2 = await a.connect();
    const snapA = await emitAck(sa2, "session:join", { sessionId });
    expect(snapA.status).toBe("active");
    expect(snapA.view.round).toBe(round);
    const aView = JSON.stringify(snapA.view);
    expect(aView).not.toContain('"defend"'); // partner's pending order is not visible
    expect(snapA.view.players.find((p: any) => p.seat === bSeat).submitted).toBe(true);

    // A submits: the round resolves, B's orders are revealed in the resolution history.
    const resolved = waitForState(sa2, (s) => s.view?.round === round + 1);
    await emitAck(sa2, "session:action", { sessionId, clientActionId: "a-r1", action: { type: "submit", round, orders: [] } });
    const after = await resolved;
    expect(JSON.stringify(after.view.lastResolution)).toContain("defend");
    const actions = await prisma.gameAction.count({ where: { sessionId } });
    expect(actions).toBe(2);

    // Forfeit -> result & rewards persisted exactly once.
    const finished = waitForState(sa2, (s) => s.status === "finished");
    await emitAck(sa2, "session:forfeit", { sessionId });
    const fin = await finished;
    expect(fin.outcome.forfeitedBy).toBe(a.userId);
    expect(await prisma.gameResult.count({ where: { sessionId } })).toBe(1);
    a.close();
  });
});

describe("Choc des couleurs — realtime sync, pause on disconnect, reconnection", () => {
  it("synchronizes both players, pauses when one disconnects and resumes on reconnect", async () => {
    const { a, b, duoId } = await pairedDuo(srv.url);
    const sessionId = await lobby(a, "color-clash", "duo-realtime");
    const sa = await a.connect();
    const sb = await b.connect();
    await emitAck(sa, "session:join", { sessionId });
    await emitAck(sb, "session:join", { sessionId });
    const countdown = waitForState(sa, (s) => s.status === "countdown");
    await emitAck(sa, "session:ready", { sessionId, ready: true });
    await emitAck(sb, "session:ready", { sessionId, ready: true });
    await countdown;
    await waitForState(sa, (s) => s.status === "active");
    const meA = (await waitForState(sa, (s) => s.view && s.view.clock > 0, 8000)).view.me;

    await emitAck(sa, "session:action", { sessionId, clientActionId: "1", action: { type: "dir", dir: "right" } });
    // B observes A's painter moving (state really synchronized through the server)
    const moved = await waitForState(sb, (s) => s.view.players.find((p: any) => p.seat === meA).x >= 4, 5000);
    expect(moved.view.scores[meA]).toBeGreaterThan(1);

    // Cheating attempt: malformed action is rejected server-side
    await expect(emitAck(sa, "session:action", { sessionId, clientActionId: "2", action: { type: "teleport", x: 5 } })).rejects.toThrow();

    // B disconnects -> paused
    const paused = waitForState(sa, (s) => s.status === "paused");
    b.close();
    const p = await paused;
    const clockAtPause = p.view.clock;
    await sleep(600);

    // B reconnects -> state restored and game resumes
    const sb2 = await b.connect();
    const restored = await emitAck(sb2, "session:join", { sessionId });
    expect(restored.view.clock).toBe(clockAtPause);
    expect(restored.status).toBe("active");

    // Abandon -> outcome and rewards
    const fin = waitForState(sb2, (s) => s.status === "finished");
    await emitAck(sa, "session:forfeit", { sessionId });
    const done = await fin;
    expect(done.outcome.winnerId).toBe(b.userId);
    expect(done.result.players).toHaveLength(1); // only my own XP line
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { duoId } });
    expect(wallet.coins).toBe(150 + 5);
    a.close();
    b.close();
  });

  it("a player who never comes back forfeits after the grace period", async () => {
    const { a, b } = await pairedDuo(srv.url);
    const sessionId = await lobby(a, "color-clash", "duo-realtime");
    const sa = await a.connect();
    const sb = await b.connect();
    await emitAck(sa, "session:join", { sessionId });
    await emitAck(sb, "session:join", { sessionId });
    await emitAck(sa, "session:ready", { sessionId, ready: true });
    await emitAck(sb, "session:ready", { sessionId, ready: true });
    await waitForState(sa, (s) => s.status === "active");
    const finished = waitForState(sa, (s) => s.status === "finished", 8000);
    b.close();
    const f = await finished;
    expect(f.outcome.forfeitedBy).toBe(b.userId);
    a.close();
  });
});

describe("Guide-moi — role-based information", () => {
  it("the walker only receives its surroundings; the guide gets the full map", async () => {
    const { a, b } = await pairedDuo(srv.url);
    const sessionId = await lobby(a, "blind-and-guide", "duo-realtime");
    const sa = await a.connect();
    const sb = await b.connect();
    await emitAck(sa, "session:join", { sessionId });
    await emitAck(sb, "session:join", { sessionId });
    // A picks the guide role: roles are swapped
    await emitAck(sa, "session:setRole", { sessionId, role: "guide" });
    const activeA = waitForState(sa, (s) => s.status === "active");
    const activeB = waitForState(sb, (s) => s.status === "active");
    await emitAck(sa, "session:ready", { sessionId, ready: true });
    await emitAck(sb, "session:ready", { sessionId, ready: true });
    const [ga, wb] = await Promise.all([activeA, activeB]);
    expect(ga.view.role).toBe("guide");
    expect(wb.view.role).toBe("walker");
    const unknown = wb.view.cells.filter((c: unknown) => c === null).length;
    expect(unknown).toBeGreaterThan(wb.view.cells.length - 30);
    expect(ga.view.cells.every((c: unknown) => c !== null)).toBe(true);
    expect(JSON.stringify(wb.view)).not.toContain("sentinels\"");
    // The guide cannot move the character
    await expect(emitAck(sa, "session:action", { sessionId, clientActionId: "g1", action: { type: "move", dir: "right" } })).rejects.toThrow();
    await emitAck(sa, "session:forfeit", { sessionId });
    a.close();
    b.close();
  });
});

describe("rewards idempotency", () => {
  it("granting the same session twice does not duplicate rewards", async () => {
    const { a, duoId } = await pairedDuo(srv.url);
    const sessionId = await lobby(a, "hidden-orders", "duo-async");
    const def = getGame("hidden-orders")!;
    const members = await prisma.duoMembership.findMany({ where: { duoId } });
    const outcome = { relation: "versus" as const, winnerId: members[0].userId, scores: { [members[0].userId]: 8, [members[1].userId]: 3 }, reason: "test", highlights: [], stats: {} };
    const input = { sessionId, duoId, def, outcome, members: members.map((m) => ({ userId: m.userId, displayName: "x" })) };
    const ctx = srv.built.ctx;
    const [r1, r2] = await Promise.all([grantSessionRewards(ctx, input), grantSessionRewards(ctx, input)]);
    await grantSessionRewards(ctx, input);
    expect(r1.duoCoins).toBe(r2.duoCoins);
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { duoId } });
    expect(wallet.coins).toBe(150 + r1.duoCoins);
    expect(await prisma.rewardGrant.count({ where: { sessionId } })).toBe(1);
    expect(await prisma.currencyTransaction.count({ where: { walletId: duoId } })).toBe(2); // welcome + one game
  });
});

describe("Duo World", () => {
  it("spends étincelles server-side and syncs the world to the partner", async () => {
    const { a, b } = await pairedDuo(srv.url);
    const sb = await b.connect();
    const updated = new Promise((resolve) => sb.once("world:updated", resolve));
    const w0 = (await a.req("GET", "/api/world")).data;
    expect(w0.coins).toBe(150);
    const placed = await a.req("POST", "/api/world/placements", { itemId: "house", x: 5, y: 3 });
    expect(placed.status).toBe(200);
    expect(placed.data.coins).toBe(50);
    await updated;
    const wb = (await b.req("GET", "/api/world")).data;
    expect(wb.placements).toHaveLength(1);

    // Overlap, unique and funds are validated on the server
    expect((await b.req("POST", "/api/world/placements", { itemId: "tree", x: 5, y: 3 })).status).toBe(400);
    expect((await b.req("POST", "/api/world/placements", { itemId: "house", x: 2, y: 4 })).status).toBe(409);
    expect((await b.req("POST", "/api/world/placements", { itemId: "fountain", x: 2, y: 4 })).status).toBe(400); // level 2 required
    for (let i = 0; i < 5; i++) await b.req("POST", "/api/world/placements", { itemId: "lamp", x: 3 + i, y: 6 });
    const w = (await b.req("GET", "/api/world")).data;
    expect(w.coins).toBe(50 - 2 * 20);
    expect(w.coins).toBeGreaterThanOrEqual(0);

    // Move & store
    const lamp = w.placements.find((p: any) => p.itemId === "lamp");
    expect((await a.req("PATCH", `/api/world/placements/${lamp.id}`, { x: 4, y: 1 })).status).toBe(200);
    expect((await a.req("DELETE", `/api/world/placements/${lamp.id}`)).data.coins).toBe(10 + 10);
    b.close();
  });

  it("joint projects require both members", async () => {
    const { a, b, duoId } = await pairedDuo(srv.url);
    await prisma.duo.update({ where: { id: duoId }, data: { xp: 10_000 } });
    await prisma.wallet.update({ where: { duoId }, data: { coins: 1000 } });
    for (const itemId of ["chrono_shard", "strategy_seal", "arena_token", "clue_fragment"])
      await prisma.inventoryItem.create({ data: { duoId, itemId, quantity: 2 } });
    const r1 = await a.req("POST", "/api/world/projects", { itemId: "observatory", x: 5, y: 4 });
    expect(r1.data.projects).toHaveLength(1);
    expect((await a.req("POST", "/api/world/projects", { itemId: "observatory", x: 5, y: 4 })).status).toBe(409);
    const r2 = await b.req("POST", "/api/world/projects", { itemId: "observatory", x: 5, y: 4 });
    expect(r2.data.placements.some((p: any) => p.itemId === "observatory")).toBe(true);
    expect(r2.data.coins).toBe(600);
    expect(r2.data.inventory.clue_fragment).toBe(0);
  });
});
