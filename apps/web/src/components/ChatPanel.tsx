"use client";
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { ClientEvents, ServerEvents, type ChatMessageDTO } from "@duoverse/engine";
import { useDuo, useMe } from "@/lib/hooks";
import { emitAck, useSocket, useSocketEvent } from "@/lib/socket";
import { api } from "@/lib/api";
import { Button, ErrorBox, Loading } from "./ui";

/** Private duo chat, realtime via socket, history via REST. */
export function ChatPanel({ compact }: { compact?: boolean }) {
  const { data: me } = useMe();
  const { data: duo } = useDuo();
  const { socket, connected } = useSocket();
  const { data, error, isLoading, mutate } = useSWR<{ messages: ChatMessageDTO[]; hasMore: boolean }>(duo?.duo ? "/api/chat/messages" : null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [body, setBody] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const lastTyping = useRef(0);

  useEffect(() => {
    if (data) setMessages(data.messages);
  }, [data]);
  // Refetch history after a reconnection (messages may have been missed).
  useEffect(() => {
    if (connected) void mutate();
  }, [connected, mutate]);
  useSocketEvent<ChatMessageDTO>(ServerEvents.chatMessage, (m) => {
    setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));
    setTyping(false);
  });
  useSocketEvent<{ userId: string }>(ServerEvents.chatTyping, (t) => {
    if (t.userId === me?.user.id) return;
    setTyping(true);
    setTimeout(() => setTyping(false), 3000);
  });
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    setSendError(null);
    setBody("");
    try {
      const m = connected ? await emitAck<ChatMessageDTO>(socket, ClientEvents.chatSend, { body: text }) : (await api<{ message: ChatMessageDTO }>("/api/chat/messages", { body: { body: text } })).message;
      setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));
    } catch (err) {
      setBody(text);
      setSendError((err as Error).message);
    }
  }

  if (!duo?.duo) return <p className="text-sm text-muted">La discussion s'ouvre une fois votre duo formé.</p>;
  const names = Object.fromEntries(duo.duo.members.map((m) => [m.userId, m.displayName]));

  return (
    <div className={clsx("flex flex-col", compact ? "h-80" : "h-[calc(100dvh-12rem)] min-h-96")}>
      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto pr-1" aria-live="polite" aria-label="Messages">
        {isLoading && <Loading />}
        {error && <ErrorBox message={error.message} onRetry={() => mutate()} />}
        {!isLoading && messages.length === 0 && <p className="py-6 text-center text-sm text-muted">Pas encore de message. Lancez la conversation.</p>}
        {messages.map((m) => {
          const mine = m.senderId === me?.user.id;
          return (
            <div key={m.id} className={clsx("flex flex-col", mine ? "items-end" : "items-start")}>
              <p className={clsx("max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] break-words whitespace-pre-wrap", mine ? "rounded-br-md bg-ion/25" : "rounded-bl-md bg-ember/15")}>{m.body}</p>
              <span className="mt-0.5 text-[11px] text-faint">
                {mine ? "Moi" : (names[m.senderId] ?? "Ancien membre")}, {new Date(m.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          );
        })}
      </div>
      <p className="h-5 text-xs text-faint">{typing ? "En train d'écrire…" : ""}</p>
      {sendError && <ErrorBox message={sendError} />}
      <form onSubmit={send} className="mt-1 flex gap-2">
        <label className="sr-only" htmlFor="chat-input">
          Message
        </label>
        <input
          id="chat-input"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            if (connected && Date.now() - lastTyping.current > 2000) {
              lastTyping.current = Date.now();
              socket?.emit(ClientEvents.chatTyping);
            }
          }}
          maxLength={1000}
          placeholder="Écrire à ton duo…"
          className="h-12 flex-1 rounded-full bg-abyss-2 px-4 text-ink outline-none focus:bg-panel focus:ring-2 focus:ring-ion"
        />
        <Button type="submit" disabled={!body.trim()}>
          Envoyer
        </Button>
      </form>
    </div>
  );
}
