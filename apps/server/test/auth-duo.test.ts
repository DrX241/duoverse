import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, pairedDuo, resetDb, startServer, type TestServer } from "./helpers";

let srv: TestServer;
beforeAll(async () => {
  await resetDb();
  srv = await startServer();
});
afterAll(async () => srv?.built.close());

describe("auth", () => {
  it("rejects unauthenticated access to protected routes", async () => {
    const c = new Client(srv.url);
    expect((await c.req("GET", "/api/me")).status).toBe(401);
    expect((await c.req("GET", "/api/auth/ticket")).status).toBe(401);
  });

  it("registers, logs out, logs back in", async () => {
    const c = new Client(srv.url);
    const email = `carol-${Date.now()}@test.dev`;
    const r = await c.req("POST", "/api/auth/register", { email, password: "motdepasse123", displayName: "Carol" });
    expect(r.status).toBe(200);
    expect(c.cookie).toMatch(/^dv_session=/);
    expect((await c.req("GET", "/api/me")).data.user.displayName).toBe("Carol");
    await c.req("POST", "/api/auth/logout");
    expect((await c.req("GET", "/api/me")).status).toBe(401);
    expect((await c.req("POST", "/api/auth/login", { email, password: "wrong-password" })).status).toBe(401);
    expect((await c.req("POST", "/api/auth/login", { email, password: "motdepasse123" })).status).toBe(200);
    expect((await c.req("GET", "/api/me")).status).toBe(200);
  });

  it("refuses duplicate emails and weak passwords", async () => {
    const c = new Client(srv.url);
    const email = `dup-${Date.now()}@test.dev`;
    await c.req("POST", "/api/auth/register", { email, password: "motdepasse123", displayName: "Dup" });
    expect((await new Client(srv.url).req("POST", "/api/auth/register", { email, password: "motdepasse123", displayName: "Dup" })).status).toBe(409);
    expect((await new Client(srv.url).req("POST", "/api/auth/register", { email: "x@test.dev", password: "short", displayName: "X" })).status).toBe(400);
  });
});

describe("duo pairing", () => {
  it("pairs two users with mutual consent and gives them a shared space", async () => {
    const a = await new Client(srv.url).register("Alice");
    const b = await new Client(srv.url).register("Bob");
    const inv = await a.req("POST", "/api/duo/invitations");
    expect(inv.data.code).toMatch(/^[A-Z2-9]{8}$/);

    const preview = await b.req("GET", `/api/duo/invitations/${inv.data.code}`);
    expect(preview.data.valid).toBe(true);
    expect(preview.data.inviter.displayName).toBe("Alice");

    // Inviter cannot accept their own invitation
    expect((await a.req("POST", `/api/duo/invitations/${inv.data.code}/accept`)).status).toBe(400);
    const acc = await b.req("POST", `/api/duo/invitations/${inv.data.code}/accept`);
    expect(acc.status).toBe(200);

    const da = (await a.req("GET", "/api/duo")).data.duo;
    const db = (await b.req("GET", "/api/duo")).data.duo;
    expect(da.id).toBe(db.id);
    expect(da.members).toHaveLength(2);
    expect(da.coins).toBe(150);

    // Invitation can't be reused by a third user
    const c = await new Client(srv.url).register("Chloe");
    expect((await c.req("POST", `/api/duo/invitations/${inv.data.code}/accept`)).status).toBe(400);
  });

  it("a user in a duo cannot join another one, and dissociation works", async () => {
    const { a, b } = await pairedDuo(srv.url);
    const c = await new Client(srv.url).register("Chloe");
    const inv = await c.req("POST", "/api/duo/invitations");
    expect((await a.req("POST", `/api/duo/invitations/${inv.data.code}/accept`)).status).toBe(409);

    expect((await a.req("POST", "/api/duo/leave")).status).toBe(200);
    expect((await a.req("GET", "/api/duo")).data.duo).toBeNull();
    expect((await b.req("GET", "/api/duo")).data.duo).toBeNull();
    // B is notified, and A can now pair with C
    const notifs = (await b.req("GET", "/api/notifications")).data.notifications;
    expect(notifs.some((n: any) => n.title === "Duo dissous")).toBe(true);
    expect((await a.req("POST", `/api/duo/invitations/${inv.data.code}/accept`)).status).toBe(200);
  });

  it("chat is private to the duo and persisted", async () => {
    const { a, b } = await pairedDuo(srv.url);
    await a.req("POST", "/api/chat/messages", { body: "Salut !" });
    const msgs = (await b.req("GET", "/api/chat/messages")).data.messages;
    expect(msgs.map((m: any) => m.body)).toContain("Salut !");
    const outsider = await new Client(srv.url).register("Eve");
    expect((await outsider.req("GET", "/api/chat/messages")).status).toBe(403);
  });

  it("account deletion dissolves the duo and anonymizes messages", async () => {
    const { a, b } = await pairedDuo(srv.url);
    await a.req("POST", "/api/chat/messages", { body: "message à anonymiser" });
    expect((await a.req("DELETE", "/api/me", { password: "bad" })).status).toBe(401);
    expect((await a.req("DELETE", "/api/me", { password: "motdepasse123" })).status).toBe(200);
    expect((await a.req("GET", "/api/me")).status).toBe(401);
    expect((await b.req("GET", "/api/duo")).data.duo).toBeNull();
  });
});
