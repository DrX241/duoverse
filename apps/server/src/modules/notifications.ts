import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import type { Server as IOServer } from "socket.io";
import { ServerEvents, type NotificationDTO } from "@duoverse/engine";
import { rooms, type AppContext } from "../context";
import { requireUser } from "./auth";

export type NotificationType = "invite" | "turn" | "partner-online" | "world" | "duo" | "game-finished" | "achievement";

const PREF_KEY: Partial<Record<NotificationType, "notifyInvites" | "notifyTurn" | "notifyPartnerOnline" | "notifyWorld">> = {
  invite: "notifyInvites",
  turn: "notifyTurn",
  "partner-online": "notifyPartnerOnline",
  world: "notifyWorld",
};

export const toNotificationDTO = (n: {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDTO => ({
  ...n,
  readAt: n.readAt?.toISOString() ?? null,
  createdAt: n.createdAt.toISOString(),
});

/**
 * In-app notifications (persisted + pushed over the socket).
 * Respects user preferences. Never sends guilt-inducing messages about partner absence.
 */
export class Notifier {
  constructor(
    private prisma: PrismaClient,
    private io: IOServer,
  ) {}

  async notify(userId: string, type: NotificationType, title: string, body: string, link: string | null = null) {
    const key = PREF_KEY[type];
    if (key) {
      const prefs = await this.prisma.userPreferences.findUnique({ where: { userId } });
      if (prefs && !prefs[key]) return null;
    }
    // Collapse duplicates: a single unread "turn" notification per link.
    if (type === "turn" && link) {
      const existing = await this.prisma.notification.findFirst({ where: { userId, type, link, readAt: null } });
      if (existing) return existing;
    }
    const n = await this.prisma.notification.create({ data: { userId, type, title, body, link } });
    this.io.to(rooms.user(userId)).emit(ServerEvents.notification, toNotificationDTO(n));
    return n;
  }
}

export function notificationRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get("/api/notifications", async (req) => {
    const userId = requireUser(req);
    const list = await ctx.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return { notifications: list.map(toNotificationDTO), unread: list.filter((n) => !n.readAt).length };
  });

  app.post("/api/notifications/read", async (req) => {
    const userId = requireUser(req);
    const body = (req.body ?? {}) as { ids?: string[] };
    await ctx.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(Array.isArray(body.ids) ? { id: { in: body.ids.slice(0, 100) } } : {}) },
      data: { readAt: new Date() },
    });
    return { ok: true };
  });
}
