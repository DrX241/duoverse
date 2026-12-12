import type { FastifyInstance } from "fastify";
import { ServerEvents, type ChatMessageDTO } from "@duoverse/engine";
import { rooms, type AppContext } from "../context";
import { badRequest } from "../lib/errors";
import { requireUser } from "./auth";
import { requireDuo } from "./duo";

const MAX_LEN = 1000;
const recent = new Map<string, number[]>();

const toDTO = (m: { id: string; duoId: string; senderId: string | null; body: string; kind: string; createdAt: Date }): ChatMessageDTO => ({
  id: m.id,
  duoId: m.duoId,
  senderId: m.senderId ?? "deleted",
  body: m.body,
  kind: m.kind as ChatMessageDTO["kind"],
  createdAt: m.createdAt.toISOString(),
});

/** Private duo chat. Messages are never sent to any third-party (AI or otherwise). */
export async function sendChatMessage(ctx: AppContext, userId: string, rawBody: string) {
  const body = rawBody.trim();
  if (!body) throw badRequest("Message vide.");
  if (body.length > MAX_LEN) throw badRequest(`Message trop long (${MAX_LEN} caractères max).`);
  const now = Date.now();
  const times = (recent.get(userId) ?? []).filter((t) => now - t < 10_000);
  if (times.length >= 15) throw badRequest("Doucement ! Trop de messages en peu de temps.");
  times.push(now);
  recent.set(userId, times);

  const duo = await requireDuo(ctx, userId);
  const msg = await ctx.prisma.message.create({ data: { duoId: duo.id, senderId: userId, body } });
  const dto = toDTO(msg);
  ctx.io.to(rooms.duo(duo.id)).emit(ServerEvents.chatMessage, dto);
  return dto;
}

export function chatRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get<{ Querystring: { before?: string } }>("/api/chat/messages", async (req) => {
    const userId = requireUser(req);
    const duo = await requireDuo(ctx, userId);
    const before = req.query.before ? new Date(req.query.before) : undefined;
    const msgs = await ctx.prisma.message.findMany({
      where: { duoId: duo.id, ...(before && !isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return { messages: msgs.reverse().map(toDTO), hasMore: msgs.length === 50 };
  });

  app.post("/api/chat/messages", async (req) => {
    const userId = requireUser(req);
    const body = (req.body as { body?: unknown })?.body;
    if (typeof body !== "string") throw badRequest("Message invalide.");
    return { message: await sendChatMessage(ctx, userId, body) };
  });
}
