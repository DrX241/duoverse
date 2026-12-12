import type { Prisma } from "@prisma/client";
import {
  getGame,
  listGames,
  randomSeed,
  ServerEvents,
  type AnyGameDefinition,
  type GameEvent,
  type LobbyMember,
  type Outcome,
  type PlayerSeat,
  type SessionSnapshot,
  type SessionStatus,
} from "@duoverse/engine";
import { rooms, type AppContext } from "../context";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { grantSessionRewards, type GrantResult } from "./rewards";

interface Member {
  userId: string;
  displayName: string;
  seat: number;
  role: string | null;
  ready: boolean;
}

interface Live {
  id: string;
  gameId: string;
  def: AnyGameDefinition;
  duoId: string;
  mode: string;
  hostId: string;
  status: Exclude<SessionStatus, "countdown">;
  config: Record<string, unknown>;
  seed: number;
  members: Member[];
  state: any | null;
  version: number;
  seq: number;
  countdownEndsAt: number | null;
  countdownTimer?: NodeJS.Timeout;
  tickTimer?: NodeJS.Timeout;
  snapshotTimer?: NodeJS.Timeout;
  graceTimers: Map<string, NodeJS.Timeout>;
  unloadTimer?: NodeJS.Timeout;
  connections: Map<string, Set<string>>;
  outcome: Outcome | null;
  result: GrantResult | null;
  queue: Promise<unknown>;
  seenActions: Set<string>;
  pendingActions: Prisma.GameActionCreateManyInput[];
  dirty: boolean;
  actionBudget: Map<string, { tokens: number; at: number }>;
}

const DB_STATUS: Record<Live["status"], "LOBBY" | "ACTIVE" | "PAUSED" | "FINISHED" | "CANCELLED"> = {
  lobby: "LOBBY",
  active: "ACTIVE",
  paused: "PAUSED",
  finished: "FINISHED",
  cancelled: "CANCELLED",
};
const COUNTDOWN_MS = 3000;
const SNAPSHOT_MS = 2000;
const UNLOAD_MS = 5 * 60_000;
const MAX_SEEN_ACTIONS = 2000;

/**
 * Authoritative multiplayer runtime.
 * - Holds live sessions in memory, serializes every mutation through a per-session queue.
 * - Turn-based games: every accepted action is persisted (state + action log) BEFORE broadcasting.
 * - Realtime games: server tick loop; state snapshot + action log flushed every 2s and on pause/end.
 * - Each client only ever receives `def.getView(state, itsUserId)`.
 */
export class SessionManager {
  private live = new Map<string, Live>();

  constructor(private ctx: AppContext) {}

  // ───────────────────────── lifecycle ─────────────────────────

  /** After a restart no tick loop is running: realtime sessions become PAUSED until players reconnect. */
  async recoverAfterRestart() {
    const r = await this.ctx.prisma.gameSession.updateMany({
      where: { status: "ACTIVE", gameId: { in: realtimeGameIds() } },
      data: { status: "PAUSED" },
    });
    if (r.count) this.ctx.log.info({ count: r.count }, "realtime sessions paused after restart");
  }

  async shutdown() {
    for (const live of this.live.values()) {
      this.stopTimers(live);
      await this.flush(live).catch(() => undefined);
    }
    this.live.clear();
  }

  private run<T>(live: Live, fn: () => Promise<T> | T): Promise<T> {
    const next = live.queue.then(fn, fn);
    live.queue = next.catch(() => undefined);
    return next;
  }

  private async load(sessionId: string): Promise<Live | null> {
    const existing = this.live.get(sessionId);
    if (existing) return existing;
    const s = await this.ctx.prisma.gameSession.findUnique({
      where: { id: sessionId },
      include: { participants: { include: { user: true } }, state: true, result: true },
    });
    if (!s) return null;
    const def = getGame(s.gameId);
    if (!def) return null;
    const again = this.live.get(sessionId); // concurrent load
    if (again) return again;
    let result: GrantResult | null = null;
    if (s.result) {
      const grant = await this.ctx.prisma.rewardGrant.findUnique({ where: { idempotencyKey: `session:${s.id}` } });
      result = (grant?.payload as unknown as GrantResult) ?? null;
    }
    const live: Live = {
      id: s.id,
      gameId: s.gameId,
      def,
      duoId: s.duoId,
      mode: s.mode,
      hostId: s.hostId,
      status: s.status.toLowerCase() as Live["status"],
      config: s.config as Record<string, unknown>,
      seed: s.seed,
      members: s.participants
        .filter((p) => p.userId)
        .map((p) => ({ userId: p.userId!, displayName: p.user?.displayName ?? "?", seat: p.seat, role: p.role, ready: p.ready }))
        .sort((a, b) => a.seat - b.seat),
      state: s.state?.state ?? null,
      version: s.state?.version ?? 0,
      seq: await this.ctx.prisma.gameAction.count({ where: { sessionId: s.id } }),
      countdownEndsAt: null,
      graceTimers: new Map(),
      connections: new Map(),
      outcome: (s.result?.outcome as unknown as Outcome) ?? null,
      result,
      queue: Promise.resolve(),
      seenActions: new Set(),
      pendingActions: [],
      dirty: false,
      actionBudget: new Map(),
    };
    this.live.set(s.id, live);
    return live;
  }

  private member(live: Live, userId: string): Member {
    const m = live.members.find((x) => x.userId === userId);
    if (!m) throw forbidden("Tu ne participes pas à cette partie.");
    return m;
  }

  // ───────────────────────── lobby ─────────────────────────

  async createLobby(userId: string, input: { gameId: string; mode: string; config?: unknown; rematchOf?: string }) {
    const def = getGame(input.gameId);
    if (!def) throw notFound("Jeu inconnu.");
    if (!def.manifest.modes.includes(input.mode as any)) throw badRequest("Ce mode n'est pas disponible pour ce jeu.");
    const config = def.configSchema.safeParse(input.config ?? def.defaultConfig);
    if (!config.success) throw badRequest("Configuration invalide.");

    const membership = await this.ctx.prisma.duoMembership.findFirst({
      where: { userId, active: true, duo: { status: "ACTIVE" } },
      include: { duo: { include: { memberships: { where: { active: true }, include: { user: true } } } } },
    });
    if (!membership) throw forbidden("Forme d'abord un duo pour inviter ton ou ta partenaire.");
    const duo = membership.duo;
    if (duo.memberships.length !== 2) throw forbidden("Ton duo doit compter deux membres.");

    // One open lobby per game and duo: joining it instead of creating duplicates.
    const open = await this.ctx.prisma.gameSession.findFirst({ where: { duoId: duo.id, gameId: def.manifest.id, status: "LOBBY" } });
    if (open) return { sessionId: open.id, existing: true };

    const roles = def.manifest.roles.map((r) => r.id);
    const ordered = [...duo.memberships].sort((a) => (a.userId === userId ? -1 : 1));
    const session = await this.ctx.prisma.gameSession.create({
      data: {
        gameId: def.manifest.id,
        gameVersion: def.manifest.version,
        duoId: duo.id,
        mode: input.mode,
        config: config.data as Prisma.InputJsonValue,
        seed: randomSeed(),
        hostId: userId,
        rematchOfId: input.rematchOf ?? null,
        participants: {
          create: ordered.map((m, seat) => ({ userId: m.userId, seat, role: roles[seat] ?? null, ready: false })),
        },
      },
    });
    const host = ordered[0].user.displayName;
    const partner = ordered[1];
    await this.ctx.notifier.notify(
      partner.userId,
      "invite",
      input.rematchOf ? "Revanche demandée !" : "Invitation à jouer",
      `${host} t'invite à une partie de ${def.manifest.name}.`,
      `/play/session/${session.id}`,
    );
    return { sessionId: session.id, existing: false };
  }

  async join(socketId: string, userId: string, sessionId: string): Promise<SessionSnapshot> {
    const live = await this.load(sessionId);
    if (!live) throw notFound("Partie introuvable.");
    return this.run(live, async () => {
      this.member(live, userId);
      let set = live.connections.get(userId);
      if (!set) live.connections.set(userId, (set = new Set()));
      set.add(socketId);
      this.ctx.io.in(socketId).socketsJoin(rooms.sessionUser(live.id, userId));
      this.ctx.presence.setSession(userId, live.id);
      if (live.unloadTimer) clearTimeout(live.unloadTimer);
      const grace = live.graceTimers.get(userId);
      if (grace) {
        clearTimeout(grace);
        live.graceTimers.delete(userId);
      }
      if (live.status === "paused" && this.allConnected(live)) this.resumeRealtime(live);
      await this.maybeStart(live);
      this.broadcast(live);
      return this.snapshot(live, userId);
    });
  }

  async leaveSocket(socketId: string, userId: string, sessionId?: string) {
    const targets = sessionId ? [this.live.get(sessionId)].filter(Boolean) as Live[] : [...this.live.values()];
    for (const live of targets) {
      const set = live.connections.get(userId);
      if (!set?.delete(socketId)) continue;
      this.ctx.io.in(socketId).socketsLeave(rooms.sessionUser(live.id, userId));
      if (set.size > 0) continue;
      live.connections.delete(userId);
      await this.run(live, () => this.onMemberGone(live, userId));
    }
  }

  private async onMemberGone(live: Live, userId: string) {
    if (live.countdownTimer) this.cancelCountdown(live);
    if (live.status === "active" && live.def.manifest.timing === "realtime") {
      // Pause and give the player time to come back before counting it as an abandon.
      this.pauseRealtime(live);
      await this.flush(live);
      live.graceTimers.set(
        userId,
        setTimeout(() => {
          void this.run(live, async () => {
            if (live.status !== "paused" || live.connections.has(userId)) return;
            live.graceTimers.delete(userId);
            live.state = live.def.forfeit(live.state, userId, { now: Date.now() });
            await this.finish(live);
            this.broadcast(live);
          });
        }, this.ctx.config.RECONNECT_GRACE_MS),
      );
    }
    this.broadcast(live);
    this.scheduleUnload(live);
  }

  async setRole(userId: string, sessionId: string, role: string) {
    const live = await this.requireLive(sessionId);
    return this.run(live, async () => {
      const me = this.member(live, userId);
      if (live.status !== "lobby") throw conflict("La partie a déjà commencé.");
      const roles = live.def.manifest.roles.map((r) => r.id);
      if (!roles.includes(role)) throw badRequest("Rôle inconnu.");
      const other = live.members.find((m) => m.userId !== userId);
      if (other && other.role === role) other.role = me.role; // swap
      me.role = role;
      for (const m of live.members) m.ready = false; // roles changed: everyone confirms again
      this.cancelCountdown(live);
      await this.persistMembers(live);
      this.broadcast(live);
    });
  }

  async setConfig(userId: string, sessionId: string, config: unknown) {
    const live = await this.requireLive(sessionId);
    return this.run(live, async () => {
      this.member(live, userId);
      if (live.status !== "lobby") throw conflict("La partie a déjà commencé.");
      if (live.hostId !== userId) throw forbidden("Seul l'hôte peut modifier la configuration.");
      const parsed = live.def.configSchema.safeParse({ ...live.def.defaultConfig, ...(config as object) });
      if (!parsed.success) throw badRequest("Configuration invalide.");
      live.config = parsed.data;
      for (const m of live.members) m.ready = false;
      this.cancelCountdown(live);
      await this.ctx.prisma.gameSession.update({ where: { id: live.id }, data: { config: parsed.data as Prisma.InputJsonValue } });
      await this.persistMembers(live);
      this.broadcast(live);
    });
  }

  async setReady(userId: string, sessionId: string, ready: boolean) {
    const live = await this.requireLive(sessionId);
    return this.run(live, async () => {
      const me = this.member(live, userId);
      if (live.status !== "lobby") throw conflict("La partie a déjà commencé.");
      me.ready = ready;
      if (!ready) this.cancelCountdown(live);
      await this.persistMembers(live);
      await this.maybeStart(live);
      this.broadcast(live);
    });
  }

  async cancel(userId: string, sessionId: string) {
    const live = await this.requireLive(sessionId);
    return this.run(live, async () => {
      this.member(live, userId);
      if (live.status !== "lobby") throw conflict("Seul un salon peut être annulé. En cours de partie, utilise Abandonner.");
      await this.setCancelled(live);
    });
  }

  async cancelAllForDuo(duoId: string) {
    const sessions = await this.ctx.prisma.gameSession.findMany({ where: { duoId, status: { in: ["LOBBY", "ACTIVE", "PAUSED"] } } });
    for (const s of sessions) {
      const live = await this.load(s.id);
      if (live) await this.run(live, () => this.setCancelled(live));
    }
  }

  private async setCancelled(live: Live) {
    this.stopTimers(live);
    live.status = "cancelled";
    await this.ctx.prisma.gameSession.update({ where: { id: live.id }, data: { status: "CANCELLED", endedAt: new Date() } });
    this.broadcast(live);
    this.scheduleUnload(live, 10_000);
  }

  private allConnected(live: Live) {
    return live.members.every((m) => live.connections.has(m.userId));
  }

  private async maybeStart(live: Live) {
    if (live.status !== "lobby" || live.countdownTimer) return;
    if (live.members.length !== 2 || !live.members.every((m) => m.ready)) return;
    const realtime = live.def.manifest.timing === "realtime";
    if (realtime && !this.allConnected(live)) return;
    if (!realtime) {
      // Turn-based / async: no need for both players to be online at the same time.
      await this.start(live);
      return;
    }
    live.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    live.countdownTimer = setTimeout(() => {
      void this.run(live, async () => {
        live.countdownTimer = undefined;
        if (live.status !== "lobby" || !this.allConnected(live) || !live.members.every((m) => m.ready)) {
          live.countdownEndsAt = null;
          this.broadcast(live);
          return;
        }
        await this.start(live);
        this.broadcast(live);
      });
    }, COUNTDOWN_MS);
  }

  private cancelCountdown(live: Live) {
    if (live.countdownTimer) clearTimeout(live.countdownTimer);
    live.countdownTimer = undefined;
    live.countdownEndsAt = null;
  }

  private async start(live: Live) {
    live.countdownEndsAt = null;
    const seats: PlayerSeat[] = live.members.map((m) => ({ playerId: m.userId, seat: m.seat, role: m.role ?? "player", displayName: m.displayName }));
    const now = Date.now();
    live.state = live.def.setup({ seats, seed: live.seed, config: live.config, now });
    live.status = "active";
    live.version = 1;
    await this.ctx.prisma.$transaction([
      this.ctx.prisma.gameSession.update({ where: { id: live.id }, data: { status: "ACTIVE", startedAt: new Date(now), lastActivityAt: new Date(now) } }),
      this.ctx.prisma.gameState.upsert({
        where: { sessionId: live.id },
        create: { sessionId: live.id, state: live.state, version: live.version },
        update: { state: live.state, version: live.version },
      }),
    ]);
    if (live.def.manifest.timing === "realtime") this.startLoops(live);
    else await this.notifyAwaiting(live);
  }

  // ───────────────────────── gameplay ─────────────────────────

  async action(userId: string, envelope: { sessionId: string; clientActionId: string; action: unknown }) {
    const live = await this.requireLive(envelope.sessionId);
    return this.run(live, async () => {
      this.member(live, userId);
      if (live.status === "paused") throw conflict("La partie est en pause.");
      if (live.status !== "active") throw conflict("La partie n'est pas en cours.");
      const key = `${userId}:${envelope.clientActionId}`;
      if (live.seenActions.has(key)) return { duplicate: true, version: live.version };
      if (!this.consumeBudget(live, userId)) throw badRequest("Trop d'actions, ralentis un peu.");
      const parsed = live.def.actionSchema.safeParse(envelope.action);
      if (!parsed.success) throw badRequest("Action invalide.");
      const res = live.def.applyAction(live.state, userId, parsed.data, { now: Date.now() });
      if (!res.ok) throw badRequest(res.error, "ILLEGAL_ACTION");

      this.remember(live, key);
      live.seq++;
      const actionRow: Prisma.GameActionCreateManyInput = {
        sessionId: live.id,
        userId,
        clientActionId: `${userId}:${envelope.clientActionId}`,
        seq: live.seq,
        payload: parsed.data as Prisma.InputJsonValue,
      };

      if (live.def.manifest.timing === "turn-based") {
        // Durability first: the action and the new state are committed together.
        try {
          await this.ctx.prisma.$transaction([
            this.ctx.prisma.gameAction.create({ data: actionRow }),
            this.ctx.prisma.gameState.update({ where: { sessionId: live.id }, data: { state: res.state, version: live.version + 1 } }),
            this.ctx.prisma.gameSession.update({ where: { id: live.id }, data: { lastActivityAt: new Date() } }),
          ]);
        } catch (e: any) {
          live.seq--;
          if (e?.code === "P2002") return { duplicate: true, version: live.version }; // already applied (other process / retry)
          throw e;
        }
        live.state = res.state;
        live.version++;
      } else {
        live.state = res.state;
        live.version++;
        live.pendingActions.push(actionRow);
        live.dirty = true;
      }
      this.emitEvents(live, res.events);
      if (live.def.getOutcome(live.state)) await this.finish(live);
      else if (live.def.manifest.timing === "turn-based") await this.notifyAwaiting(live);
      this.broadcast(live);
      return { duplicate: false, version: live.version };
    });
  }

  async forfeit(userId: string, sessionId: string) {
    const live = await this.requireLive(sessionId);
    return this.run(live, async () => {
      this.member(live, userId);
      if (live.status !== "active" && live.status !== "paused") throw conflict("La partie n'est pas en cours.");
      live.state = live.def.forfeit(live.state, userId, { now: Date.now() });
      live.dirty = true;
      await this.finish(live);
      this.broadcast(live);
    });
  }

  private consumeBudget(live: Live, userId: string) {
    // Token bucket: 15 actions/s sustained, burst 30.
    const now = Date.now();
    const b = live.actionBudget.get(userId) ?? { tokens: 30, at: now };
    b.tokens = Math.min(30, b.tokens + ((now - b.at) / 1000) * 15);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    live.actionBudget.set(userId, b);
    return true;
  }

  private remember(live: Live, key: string) {
    live.seenActions.add(key);
    if (live.seenActions.size > MAX_SEEN_ACTIONS) {
      const first = live.seenActions.values().next().value;
      if (first) live.seenActions.delete(first);
    }
  }

  private startLoops(live: Live) {
    const tickMs = live.def.tickMs ?? 100;
    live.tickTimer = setInterval(() => {
      void this.run(live, async () => {
        if (live.status !== "active" || !live.def.tick) return;
        const { state, events } = live.def.tick(live.state, { now: Date.now() });
        live.state = state;
        live.version++;
        live.dirty = true;
        this.emitEvents(live, events);
        if (live.def.getOutcome(live.state)) await this.finish(live);
        this.broadcast(live);
      });
    }, tickMs);
    live.snapshotTimer = setInterval(() => void this.run(live, () => this.flush(live)), SNAPSHOT_MS);
  }

  private pauseRealtime(live: Live) {
    if (live.status !== "active") return;
    live.state = live.def.pause ? live.def.pause(live.state, { now: Date.now() }) : live.state;
    live.status = "paused";
    live.dirty = true;
    this.stopTimers(live);
    void this.ctx.prisma.gameSession.update({ where: { id: live.id }, data: { status: "PAUSED" } }).catch(() => undefined);
  }

  private resumeRealtime(live: Live) {
    live.state = live.def.resume ? live.def.resume(live.state, { now: Date.now() }) : live.state;
    live.status = "active";
    live.dirty = true;
    void this.ctx.prisma.gameSession.update({ where: { id: live.id }, data: { status: "ACTIVE" } }).catch(() => undefined);
    this.startLoops(live);
  }

  /** Persist buffered realtime state & actions. */
  private async flush(live: Live) {
    if (!live.dirty || !live.state) return;
    live.dirty = false;
    const actions = live.pendingActions.splice(0);
    await this.ctx.prisma.$transaction([
      ...(actions.length ? [this.ctx.prisma.gameAction.createMany({ data: actions, skipDuplicates: true })] : []),
      this.ctx.prisma.gameState.update({ where: { sessionId: live.id }, data: { state: live.state, version: live.version } }),
      this.ctx.prisma.gameSession.update({ where: { id: live.id }, data: { lastActivityAt: new Date() } }),
    ]);
  }

  private async finish(live: Live) {
    if (live.status === "finished") return;
    const outcome = live.def.getOutcome(live.state);
    if (!outcome) return;
    this.stopTimers(live);
    live.status = "finished";
    live.outcome = outcome;
    live.dirty = true;
    await this.flush(live);
    live.result = await grantSessionRewards(this.ctx, {
      sessionId: live.id,
      duoId: live.duoId,
      def: live.def,
      outcome,
      members: live.members,
    });
    for (const m of live.members) {
      if (!live.connections.has(m.userId))
        await this.ctx.notifier.notify(m.userId, "game-finished", `${live.def.manifest.name} terminé`, "Les résultats de votre partie sont disponibles.", `/play/session/${live.id}`);
    }
    this.scheduleUnload(live);
  }

  private stopTimers(live: Live) {
    if (live.tickTimer) clearInterval(live.tickTimer);
    if (live.snapshotTimer) clearInterval(live.snapshotTimer);
    if (live.countdownTimer) clearTimeout(live.countdownTimer);
    live.tickTimer = live.snapshotTimer = live.countdownTimer = undefined;
    live.countdownEndsAt = null;
  }

  private scheduleUnload(live: Live, ms = UNLOAD_MS) {
    if (live.connections.size > 0 && live.status !== "cancelled") return;
    if (live.unloadTimer) clearTimeout(live.unloadTimer);
    live.unloadTimer = setTimeout(() => {
      if (live.connections.size > 0 || live.tickTimer) return;
      void this.run(live, async () => {
        await this.flush(live);
        for (const t of live.graceTimers.values()) clearTimeout(t);
        this.live.delete(live.id);
      });
    }, ms);
  }

  private async notifyAwaiting(live: Live) {
    const awaiting: string[] = live.def.awaiting?.(live.state) ?? [];
    for (const uid of awaiting) {
      if (live.connections.has(uid)) continue;
      await this.ctx.notifier.notify(uid, "turn", "C'est ton tour", `Ta partie de ${live.def.manifest.name} t'attend.`, `/play/session/${live.id}`);
    }
  }

  // ───────────────────────── views ─────────────────────────

  private async requireLive(sessionId: string) {
    const live = await this.load(sessionId);
    if (!live) throw notFound("Partie introuvable.");
    return live;
  }

  private emitEvents(live: Live, events: GameEvent[] | undefined) {
    if (!events?.length) return;
    for (const m of live.members) {
      const visible = events.filter((e) => !e.to || e.to.includes(m.userId)).map(({ to: _to, ...e }) => e);
      if (visible.length) this.ctx.io.to(rooms.sessionUser(live.id, m.userId)).emit(ServerEvents.sessionEvent, { sessionId: live.id, events: visible });
    }
  }

  private broadcast(live: Live) {
    for (const m of live.members) {
      this.ctx.io.to(rooms.sessionUser(live.id, m.userId)).emit(ServerEvents.sessionState, this.snapshot(live, m.userId));
    }
  }

  snapshot(live: Live, userId: string): SessionSnapshot & { result: unknown; hostId: string } {
    const members: LobbyMember[] = live.members.map((m) => ({
      userId: m.userId,
      displayName: m.displayName,
      seat: m.seat,
      role: m.role,
      ready: m.ready,
      connected: live.connections.has(m.userId),
    }));
    return {
      sessionId: live.id,
      gameId: live.gameId,
      gameVersion: live.def.manifest.version,
      mode: live.mode,
      hostId: live.hostId,
      status: live.status === "lobby" && live.countdownEndsAt ? "countdown" : live.status,
      config: live.config,
      members,
      countdownEndsAt: live.countdownEndsAt,
      view: live.state ? live.def.getView(live.state, userId) : null,
      version: live.version,
      outcome: live.outcome,
      awaiting: live.state && live.status === "active" ? (live.def.awaiting?.(live.state) ?? []) : [],
      serverTime: Date.now(),
      result: live.result
        ? {
            ...live.result,
            // Each player only sees their own individual XP line.
            players: live.result.players.filter((p) => p.playerId === userId),
          }
        : null,
    };
  }

  private async persistMembers(live: Live) {
    await this.ctx.prisma.$transaction(
      live.members.map((m) =>
        this.ctx.prisma.gameParticipant.update({
          where: { sessionId_seat: { sessionId: live.id, seat: m.seat } },
          data: { role: m.role, ready: m.ready },
        }),
      ),
    );
  }

  /** For tests & diagnostics. */
  isLoaded(sessionId: string) {
    return this.live.has(sessionId);
  }
}

function realtimeGameIds(): string[] {
  return listGames()
    .filter((g) => g.manifest.timing === "realtime")
    .map((g) => g.manifest.id);
}
