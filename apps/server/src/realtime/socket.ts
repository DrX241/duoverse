import type { Server as IOServer, Socket } from "socket.io";
import { z } from "zod";
import { ClientEvents, ServerEvents, type Ack } from "@duoverse/engine";
import { rooms, type AppContext } from "../context";
import { HttpError } from "../lib/errors";
import { verifyTicket } from "../lib/crypto";
import { getActiveDuo, partnerOf } from "../modules/duo";
import { sendChatMessage } from "../modules/chat";

type AckFn<T = unknown> = (ack: Ack<T>) => void;

/** Wraps a handler: validates, catches errors, always answers the ack. */
function handler<T>(fn: (payload: any) => Promise<T>) {
  return async (payload: unknown, ack?: AckFn<T>) => {
    try {
      const data = await fn(payload);
      ack?.({ ok: true, data });
    } catch (e) {
      const message = e instanceof HttpError ? e.message : "Erreur serveur.";
      if (!(e instanceof HttpError)) console.error(e);
      ack?.({ ok: false, error: message });
    }
  };
}

const sessionIdSchema = z.object({ sessionId: z.string().min(1).max(64) });

export function setupSockets(io: IOServer, ctx: AppContext) {
  io.use((socket, next) => {
    const ticket = socket.handshake.auth?.ticket;
    const verified = typeof ticket === "string" ? verifyTicket(ctx.config.SESSION_SECRET, ticket) : null;
    if (!verified) return next(new Error("unauthorized"));
    socket.data.userId = verified.uid;
    next();
  });

  io.on("connection", (socket: Socket) => {
    const userId: string = socket.data.userId;
    socket.join(rooms.user(userId));
    // Handlers are registered synchronously below; async work must not delay them
    // (events emitted right after "connect" would otherwise be lost).
    const cameOnline = ctx.presence.connect(userId, socket.id);
    void (async () => {
      const duo = await getActiveDuo(ctx, userId).catch(() => null);
      if (duo && socket.connected) socket.join(rooms.duo(duo.id));
      if (cameOnline) await announcePresence(ctx, userId, true);
    })().catch((e) => ctx.log.error(e));

    socket.on(
      ClientEvents.sessionJoin,
      handler(async (p) => {
        const { sessionId } = sessionIdSchema.parse(p);
        return ctx.sessions.join(socket.id, userId, sessionId);
      }),
    );
    socket.on(
      ClientEvents.sessionLeave,
      handler(async (p) => {
        const { sessionId } = sessionIdSchema.parse(p);
        await ctx.sessions.leaveSocket(socket.id, userId, sessionId);
        ctx.presence.setSession(userId, null);
        return true;
      }),
    );
    socket.on(
      ClientEvents.sessionSetRole,
      handler(async (p) => {
        const { sessionId, role } = sessionIdSchema.extend({ role: z.string().max(40) }).parse(p);
        await ctx.sessions.setRole(userId, sessionId, role);
        return true;
      }),
    );
    socket.on(
      ClientEvents.sessionReady,
      handler(async (p) => {
        const { sessionId, ready } = sessionIdSchema.extend({ ready: z.boolean() }).parse(p);
        await ctx.sessions.setReady(userId, sessionId, ready);
        return true;
      }),
    );
    socket.on(
      ClientEvents.sessionConfig,
      handler(async (p) => {
        const { sessionId, config } = sessionIdSchema.extend({ config: z.record(z.unknown()) }).parse(p);
        await ctx.sessions.setConfig(userId, sessionId, config);
        return true;
      }),
    );
    socket.on(
      ClientEvents.sessionAction,
      handler(async (p) => {
        const env = sessionIdSchema.extend({ clientActionId: z.string().min(1).max(64), action: z.unknown() }).parse(p);
        return ctx.sessions.action(userId, { ...env, action: env.action });
      }),
    );
    socket.on(
      ClientEvents.sessionForfeit,
      handler(async (p) => {
        const { sessionId } = sessionIdSchema.parse(p);
        await ctx.sessions.forfeit(userId, sessionId);
        return true;
      }),
    );
    /** Quick reactions inside a game (emoji only, not persisted). */
    socket.on(
      ClientEvents.sessionReaction,
      handler(async (p) => {
        const { sessionId, emoji } = sessionIdSchema.extend({ emoji: z.enum(["👍", "😂", "😮", "🔥", "🤔", "👏", "😅", "💡"]) }).parse(p);
        const d = await getActiveDuo(ctx, userId);
        const partner = d ? partnerOf(d, userId) : null;
        if (partner) io.to(rooms.sessionUser(sessionId, partner)).emit(ServerEvents.sessionReaction, { sessionId, from: userId, emoji });
        return true;
      }),
    );
    socket.on(
      ClientEvents.chatSend,
      handler(async (p) => {
        const { body } = z.object({ body: z.string() }).parse(p);
        return sendChatMessage(ctx, userId, body);
      }),
    );
    socket.on(ClientEvents.chatTyping, async () => {
      const d = await getActiveDuo(ctx, userId).catch(() => null);
      if (d) socket.to(rooms.duo(d.id)).emit(ServerEvents.chatTyping, { userId });
    });

    socket.on("disconnect", async () => {
      await ctx.sessions.leaveSocket(socket.id, userId).catch((e) => ctx.log.error(e));
      const wentOffline = ctx.presence.disconnect(userId, socket.id);
      if (wentOffline) await announcePresence(ctx, userId, false);
    });
  });
}

async function announcePresence(ctx: AppContext, userId: string, online: boolean) {
  const [duo, privacy] = await Promise.all([
    getActiveDuo(ctx, userId).catch(() => null),
    ctx.prisma.privacySettings.findUnique({ where: { userId } }),
  ]);
  if (!duo || privacy?.showPresence === false) return;
  ctx.io.to(rooms.duo(duo.id)).emit(ServerEvents.presence, { userId, online });
  const partnerId = partnerOf(duo, userId);
  if (online && partnerId && ctx.presence.isOnline(partnerId) === false) {
    // Opt-in only (notifyPartnerOnline defaults to false). Never a guilt-trip message.
    const me = duo.memberships.find((m) => m.userId === userId);
    await ctx.notifier.notify(partnerId, "partner-online", "Disponible pour jouer", `${me?.user.displayName ?? "Ton duo"} est en ligne.`, "/");
  }
}
