import type { PrismaClient } from "@prisma/client";
import type { FastifyBaseLogger } from "fastify";
import type { Server as IOServer } from "socket.io";
import type { Config } from "./config";
import type { Presence } from "./realtime/presence";
import type { Notifier } from "./modules/notifications";
import type { SessionManager } from "./games/session-manager";

/** Dependencies shared by all modules (simple manual DI for a modular monolith). */
export interface AppContext {
  config: Config;
  prisma: PrismaClient;
  io: IOServer;
  log: FastifyBaseLogger;
  presence: Presence;
  notifier: Notifier;
  sessions: SessionManager;
}

/** Socket.IO room names. */
export const rooms = {
  user: (userId: string) => `user:${userId}`,
  duo: (duoId: string) => `duo:${duoId}`,
  sessionUser: (sessionId: string, userId: string) => `session:${sessionId}:user:${userId}`,
};
