"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ClientEvents, ServerEvents, type GameEvent, type SessionSnapshot } from "@duoverse/engine";
import { emitAck, useSocket } from "./socket";
import { uid } from "./format";

export interface GrantResult {
  players: { playerId: string; xp: number }[];
  duoXp: number;
  duoCoins: number;
  material: { id: string; amount: number };
  unlockedAchievements: string[];
}
export type Snapshot<V = any> = SessionSnapshot<V> & { hostId: string; result: GrantResult | null };

/**
 * Joins a session over the socket, (re)joins automatically after reconnection,
 * keeps the latest snapshot (by version) and exposes typed commands.
 */
export function useGameSession<V = any>(sessionId: string) {
  const { socket, connected } = useSocket();
  const [snap, setSnap] = useState<Snapshot<V> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [reaction, setReaction] = useState<{ emoji: string; at: number } | null>(null);
  const clockOffset = useRef(0);

  useEffect(() => {
    if (!socket || !connected) return;
    let alive = true;
    const onState = (s: Snapshot<V>) => {
      if (s.sessionId !== sessionId) return;
      clockOffset.current = s.serverTime - Date.now();
      setSnap((prev) => (prev && prev.version > s.version && prev.status === s.status ? prev : s));
    };
    const onEvent = (e: { sessionId: string; events: GameEvent[] }) => {
      if (e.sessionId === sessionId) setEvents(e.events);
    };
    const onReaction = (r: { sessionId: string; emoji: string }) => {
      if (r.sessionId === sessionId) setReaction({ emoji: r.emoji, at: Date.now() });
    };
    socket.on(ServerEvents.sessionState, onState);
    socket.on(ServerEvents.sessionEvent, onEvent);
    socket.on(ServerEvents.sessionReaction, onReaction);
    emitAck<Snapshot<V>>(socket, ClientEvents.sessionJoin, { sessionId })
      .then((s) => {
        if (!alive) return;
        setError(null);
        onState(s);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
      socket.off(ServerEvents.sessionState, onState);
      socket.off(ServerEvents.sessionEvent, onEvent);
      socket.off(ServerEvents.sessionReaction, onReaction);
      if (socket.connected) socket.emit(ClientEvents.sessionLeave, { sessionId }, () => undefined);
    };
  }, [socket, connected, sessionId]);

  const call = useCallback(
    async (event: string, payload: Record<string, unknown>) => {
      try {
        setActionError(null);
        return await emitAck(socket, event, { sessionId, ...payload });
      } catch (e) {
        setActionError((e as Error).message);
        throw e;
      }
    },
    [socket, sessionId],
  );

  const sendAction = useCallback(
    (action: unknown) => call(ClientEvents.sessionAction, { clientActionId: uid(), action }).catch(() => undefined),
    [call],
  );

  return {
    snap,
    error,
    actionError,
    clearActionError: () => setActionError(null),
    events,
    reaction,
    connected,
    /** Server time estimate (ms), for countdowns. */
    serverNow: () => Date.now() + clockOffset.current,
    sendAction,
    setReady: (ready: boolean) => call(ClientEvents.sessionReady, { ready }).catch(() => undefined),
    setRole: (role: string) => call(ClientEvents.sessionSetRole, { role }).catch(() => undefined),
    setConfig: (config: Record<string, unknown>) => call(ClientEvents.sessionConfig, { config }).catch(() => undefined),
    forfeit: () => call(ClientEvents.sessionForfeit, {}).catch(() => undefined),
    react: (emoji: string) => call(ClientEvents.sessionReaction, { emoji }).catch(() => undefined),
  };
}
