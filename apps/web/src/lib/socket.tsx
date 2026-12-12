"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import { useSWRConfig } from "swr";
import { ServerEvents, type Ack } from "@duoverse/engine";
import { api } from "./api";

interface SocketState {
  socket: Socket | null;
  connected: boolean;
}

const Ctx = createContext<SocketState>({ socket: null, connected: false });

function socketUrl() {
  const env = process.env.NEXT_PUBLIC_SOCKET_URL;
  if (env) return env;
  return `${window.location.protocol}//${window.location.hostname}:4000`;
}

/** One realtime connection per tab, authenticated with a short-lived ticket fetched on every (re)connect. */
export function SocketProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [state, setState] = useState<SocketState>({ socket: null, connected: false });
  const { mutate } = useSWRConfig();

  useEffect(() => {
    if (!enabled) return;
    const s = io(socketUrl(), {
      transports: ["websocket", "polling"],
      auth: (cb) => {
        api<{ ticket: string }>("/api/auth/ticket")
          .then((r) => cb({ ticket: r.ticket }))
          .catch(() => cb({}));
      },
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
    });
    setState({ socket: s, connected: false });
    s.on("connect", () => setState({ socket: s, connected: true }));
    s.on("disconnect", () => setState({ socket: s, connected: false }));
    // Keep cached data fresh when the server tells us something changed.
    s.on(ServerEvents.duoUpdated, () => {
      void mutate("/api/duo");
      void mutate("/api/me");
      void mutate("/api/world");
    });
    s.on(ServerEvents.presence, () => void mutate("/api/duo"));
    s.on(ServerEvents.worldUpdated, () => void mutate("/api/world"));
    s.on(ServerEvents.notification, () => {
      void mutate("/api/notifications");
      void mutate("/api/sessions");
    });
    return () => {
      s.removeAllListeners();
      s.disconnect();
    };
  }, [enabled, mutate]);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useSocket() {
  return useContext(Ctx);
}

export function emitAck<T = unknown>(socket: Socket | null, event: string, payload: unknown, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) return reject(new Error("Connexion temps réel indisponible. Reconnexion en cours…"));
    socket.timeout(timeoutMs).emit(event, payload, (err: unknown, ack: Ack<T>) => {
      if (err) return reject(new Error("Le serveur ne répond pas. Réessaie."));
      if (!ack.ok) return reject(new Error(ack.error));
      resolve(ack.data);
    });
  });
}

export function useSocketEvent<T>(event: string, handler: (data: T) => void) {
  const { socket } = useSocket();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!socket) return;
    const fn = (d: T) => ref.current(d);
    socket.on(event, fn);
    return () => {
      socket.off(event, fn);
    };
  }, [socket, event]);
}
