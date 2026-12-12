import { ChatPanel } from "@/components/ChatPanel";

export default function ChatPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 font-display text-2xl font-bold">Discussion</h1>
      <p className="mb-4 text-sm text-muted">Privée, entre vous deux. Aucun message n'est transmis à un service tiers.</p>
      <ChatPanel />
    </div>
  );
}
