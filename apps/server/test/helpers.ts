import { io as ioClient, type Socket } from "socket.io-client";
import type { AddressInfo } from "node:net";
import { loadConfig } from "../src/config";
import { buildApp, type BuiltApp } from "../src/app";
import { createPrisma } from "../src/db";

export const prisma = createPrisma(process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL);

export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

export interface TestServer {
  built: BuiltApp;
  url: string;
}

export async function startServer(overrides: Record<string, unknown> = {}): Promise<TestServer> {
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL,
    SESSION_SECRET: "test-secret-test-secret-test-secret",
    LOG_LEVEL: "error",
    PORT: 0,
    ...overrides,
  });
  const built = await buildApp(config, { prisma, logger: false });
  await built.app.listen({ port: 0, host: "127.0.0.1" });
  const port = (built.app.server.address() as AddressInfo).port;
  return { built, url: `http://127.0.0.1:${port}` };
}

/** Minimal HTTP client keeping the session cookie, like a browser would. */
export class Client {
  cookie = "";
  sockets: Socket[] = [];
  userId = "";
  constructor(public base: string) {}

  async req<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const res = await fetch(this.base + path, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  }

  async register(name: string) {
    const r = await this.req("POST", "/api/auth/register", { email: `${name.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.dev`, password: "motdepasse123", displayName: name });
    if (r.status !== 200) throw new Error(`register failed ${JSON.stringify(r.data)}`);
    this.userId = r.data.user.id;
    return this;
  }

  async connect(): Promise<Socket> {
    const { data } = await this.req("GET", "/api/auth/ticket");
    const s = ioClient(this.base, { auth: { ticket: data.ticket }, transports: ["websocket"], forceNew: true });
    await new Promise<void>((resolve, reject) => {
      s.once("connect", () => resolve());
      s.once("connect_error", reject);
    });
    this.sockets.push(s);
    return s;
  }

  close() {
    for (const s of this.sockets) s.disconnect();
    this.sockets = [];
  }
}

export function emitAck<T = any>(s: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    s.timeout(10_000).emit(event, payload, (err: unknown, ack: any) => {
      if (err) return reject(err);
      if (!ack.ok) return reject(new Error(ack.error));
      resolve(ack.data);
    });
  });
}

/** Waits for a session:state snapshot matching the predicate. */
export function waitForState<T = any>(s: Socket, pred: (snap: any) => boolean, timeoutMs = 10_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      s.off("session:state", on);
      reject(new Error("timeout waiting for state"));
    }, timeoutMs);
    const on = (snap: any) => {
      if (pred(snap)) {
        clearTimeout(t);
        s.off("session:state", on);
        resolve(snap);
      }
    };
    s.on("session:state", on);
  });
}

export function waitForEvent<T = any>(s: Socket, event: string, timeoutMs = 10_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    s.once(event, (data: T) => {
      clearTimeout(t);
      resolve(data);
    });
  });
}

/** Two registered users already paired as a duo. */
export async function pairedDuo(base: string) {
  const a = await new Client(base).register("Alice");
  const b = await new Client(base).register("Bob");
  const inv = await a.req("POST", "/api/duo/invitations");
  const acc = await b.req("POST", `/api/duo/invitations/${inv.data.code}/accept`);
  if (acc.status !== 200) throw new Error(`accept failed ${JSON.stringify(acc.data)}`);
  return { a, b, duoId: acc.data.duoId as string };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
