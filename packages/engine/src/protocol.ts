/**
 * Realtime protocol shared by server and web client (Socket.IO event names & payloads).
 * Every client->server event uses an ack callback returning `Ack<T>`.
 */
import type { Outcome } from "./sdk/types";

export type Ack<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

export type SessionStatus = "lobby" | "countdown" | "active" | "paused" | "finished" | "cancelled";

export interface LobbyMember {
  userId: string;
  displayName: string;
  seat: number;
  role: string | null;
  ready: boolean;
  connected: boolean;
}

/** What a client knows about a session (never contains hidden game state). */
export interface SessionSnapshot<V = unknown> {
  sessionId: string;
  gameId: string;
  gameVersion: string;
  mode: string;
  status: SessionStatus;
  config: Record<string, unknown>;
  members: LobbyMember[];
  countdownEndsAt: number | null;
  /** Filtered per player via GameDefinition.getView. Null while in lobby. */
  view: V | null;
  /** Monotonic state version; clients ignore older updates. */
  version: number;
  outcome: Outcome | null;
  awaiting: string[];
  serverTime: number;
}

export interface ChatMessageDTO {
  id: string;
  duoId: string;
  senderId: string;
  body: string;
  kind: "text" | "reaction" | "system";
  createdAt: string;
}

export interface PresenceDTO {
  userId: string;
  online: boolean;
  /** Session the user is currently in, if they share presence. */
  inSession?: string | null;
}

export interface NotificationDTO {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export const ClientEvents = {
  sessionJoin: "session:join",
  sessionLeave: "session:leave",
  sessionSetRole: "session:setRole",
  sessionReady: "session:ready",
  sessionConfig: "session:config",
  sessionAction: "session:action",
  sessionForfeit: "session:forfeit",
  sessionReaction: "session:reaction",
  chatSend: "chat:send",
  chatTyping: "chat:typing",
  worldSubscribe: "world:subscribe",
} as const;

export const ServerEvents = {
  sessionState: "session:state",
  sessionEvent: "session:event",
  sessionReaction: "session:reaction",
  chatMessage: "chat:message",
  chatTyping: "chat:typing",
  presence: "presence",
  notification: "notification",
  worldUpdated: "world:updated",
  duoUpdated: "duo:updated",
} as const;

export interface ActionEnvelope {
  sessionId: string;
  /** Client-generated id. The server deduplicates on (sessionId, clientActionId). */
  clientActionId: string;
  action: unknown;
}
