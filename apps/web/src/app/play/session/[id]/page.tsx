"use client";
import clsx from "clsx";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ACHIEVEMENTS, getGame, MATERIALS, type GameManifest, type MaterialId } from "@duoverse/engine";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { SEAT_COLORS } from "@/lib/format";
import { useGameSession, type Snapshot } from "@/lib/session";
import { BOARDS, MODE_LABELS } from "@/games/registry";
import { Avatar, Button, ButtonLink, Chip, ErrorBox, Loading, Modal, Panel, SectionTitle } from "@/components/ui";
import { ChatPanel } from "@/components/ChatPanel";

const REACTIONS = ["👍", "😂", "😮", "🔥", "🤔", "👏", "😅", "💡"];

export default function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: me } = useMe();
  const session = useGameSession(id);
  const { snap, error, connected } = session;
  const def = snap ? getGame(snap.gameId) : undefined;

  if (error)
    return (
      <div className="mx-auto max-w-md pt-8">
        <ErrorBox message={error} />
        <ButtonLink href="/play" variant="secondary" className="mt-4">
          Retour aux jeux
        </ButtonLink>
      </div>
    );
  if (!snap || !def || !me) return <Loading label={connected ? "Connexion à la partie…" : "Connexion au serveur…"} />;

  const m = def.manifest;
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href={`/play/${m.id}`} className="text-sm text-muted hover:text-ink">
            ‹ {m.name}
          </Link>
          <h1 className="font-display text-xl font-bold">{statusTitle(snap.status, m)}</h1>
        </div>
        <Chip>{MODE_LABELS[snap.mode] ?? snap.mode}</Chip>
      </header>
      {(snap.status === "lobby" || snap.status === "countdown") && <Lobby session={session} manifest={m} myId={me.user.id} />}
      {(snap.status === "active" || snap.status === "paused") && <InGame session={session} manifest={m} myId={me.user.id} />}
      {snap.status === "finished" && <Results snap={snap} manifest={m} myId={me.user.id} session={session} />}
      {snap.status === "cancelled" && (
        <Panel>
          <p>Ce salon a été annulé.</p>
          <ButtonLink href="/play" className="mt-3">
            Choisir un autre jeu
          </ButtonLink>
        </Panel>
      )}
    </div>
  );
}

function statusTitle(status: string, m: GameManifest) {
  switch (status) {
    case "lobby":
      return "Salon";
    case "countdown":
      return "C'est parti…";
    case "paused":
      return "Partie en pause";
    case "finished":
      return "Fin de partie";
    case "cancelled":
      return "Salon annulé";
    default:
      return m.name;
  }
}

type SessionApi = ReturnType<typeof useGameSession>;

// ───────────────────────── Lobby ─────────────────────────

function Lobby({ session, manifest, myId }: { session: SessionApi; manifest: GameManifest; myId: string }) {
  const router = useRouter();
  const snap = session.snap!;
  const meM = snap.members.find((x) => x.userId === myId)!;
  const partner = snap.members.find((x) => x.userId !== myId);
  const realtime = manifest.timing === "realtime";
  const [now, setNow] = useState(session.serverNow());
  useEffect(() => {
    if (!snap.countdownEndsAt) return;
    const t = setInterval(() => setNow(session.serverNow()), 200);
    return () => clearInterval(t);
  }, [snap.countdownEndsAt, session]);
  const countdown = snap.countdownEndsAt ? Math.max(0, Math.ceil((snap.countdownEndsAt - now) / 1000)) : null;

  const waitingFor =
    !partner?.ready && !realtime
      ? `${partner?.displayName} pourra rejoindre plus tard : la partie démarre dès que vous êtes prêts tous les deux, même à des moments différents.`
      : realtime && !partner?.connected
        ? `En attente de ${partner?.displayName}. Ce jeu se joue en direct : vous devez être connectés en même temps.`
        : !partner?.ready
          ? `${partner?.displayName} n'est pas encore prêt·e.`
          : !meM.ready
            ? "Ton duo est prêt. À toi !"
            : "";

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Panel>
        {countdown !== null ? (
          <div className="flex flex-col items-center gap-2 py-10" role="status" aria-live="assertive">
            <span className="font-display text-7xl font-bold text-tide">{countdown}</span>
            <span className="text-muted">La partie commence</span>
          </div>
        ) : (
          <>
            <SectionTitle>Joueurs</SectionTitle>
            <ul className="grid gap-3 sm:grid-cols-2">
              {snap.members.map((mem) => (
                <li key={mem.userId} className="flex items-center gap-3 rounded-2xl bg-abyss-2 p-3" style={{ boxShadow: `inset 3px 0 0 ${SEAT_COLORS[mem.seat]}` }}>
                  <Avatar size={44} avatar={null} online={mem.connected} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {mem.displayName} {mem.userId === myId && <span className="text-sm font-normal text-muted">(toi)</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {mem.connected ? "Dans le salon" : "Absent·e"}
                      {mem.role && ` • ${manifest.roles.find((r) => r.id === mem.role)?.name ?? mem.role}`}
                    </p>
                  </div>
                  <Chip tone={mem.ready ? "ok" : "default"}>{mem.ready ? "Prêt·e" : "Pas prêt·e"}</Chip>
                </li>
              ))}
            </ul>

            {manifest.roles.length > 0 && (
              <div className="mt-5">
                <SectionTitle>Choisis ton rôle</SectionTitle>
                <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Rôle">
                  {manifest.roles.map((r) => {
                    const holder = snap.members.find((x) => x.role === r.id);
                    const mine = meM.role === r.id;
                    return (
                      <button
                        key={r.id}
                        role="radio"
                        aria-checked={mine}
                        onClick={() => !mine && session.setRole(r.id)}
                        className={clsx("rounded-2xl border p-4 text-left transition-colors", mine ? "border-tide bg-tide/10" : "border-line hover:border-muted")}
                      >
                        <p className="font-semibold">{r.name}</p>
                        <p className="mt-1 text-sm text-muted">{r.description}</p>
                        <p className="mt-2 text-xs text-faint">{holder ? (holder.userId === myId ? "Ton rôle" : `Rôle de ${holder.displayName}`) : "Libre"}</p>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-faint">Choisir le rôle de l'autre échange vos rôles. Vous pourrez les inverser à la prochaine partie.</p>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button size="lg" variant={meM.ready ? "secondary" : "duo"} onClick={() => session.setReady(!meM.ready)}>
                {meM.ready ? "Je ne suis plus prêt·e" : "Je suis prêt·e"}
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  await api(`/api/sessions/${snap.sessionId}/cancel`, { method: "POST" }).catch(() => undefined);
                  router.push("/play");
                }}
              >
                Annuler le salon
              </Button>
            </div>
            {waitingFor && <p className="mt-3 text-sm text-muted">{waitingFor}</p>}
            {session.actionError && (
              <div className="mt-3">
                <ErrorBox message={session.actionError} />
              </div>
            )}
          </>
        )}
      </Panel>
      <Panel>
        <SectionTitle>Discussion</SectionTitle>
        <ChatPanel compact />
      </Panel>
    </div>
  );
}

// ───────────────────────── In game ─────────────────────────

function InGame({ session, manifest, myId }: { session: SessionApi; manifest: GameManifest; myId: string }) {
  const snap = session.snap!;
  const Board = BOARDS[snap.gameId];
  const meM = snap.members.find((x) => x.userId === myId)!;
  const partner = snap.members.find((x) => x.userId !== myId);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [floating, setFloating] = useState<{ emoji: string; at: number } | null>(null);
  useEffect(() => {
    if (!session.reaction) return;
    setFloating(session.reaction);
    const t = setTimeout(() => setFloating(null), 2200);
    return () => clearTimeout(t);
  }, [session.reaction]);

  return (
    <div className="flex flex-col gap-3">
      {!session.connected && <ErrorBox message="Connexion perdue. Reconnexion automatique en cours : la partie reprendra là où elle en était." />}
      {snap.status === "paused" && (
        <div role="status" className="rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold">
          {partner?.connected ? "Partie en pause." : `${partner?.displayName} s'est déconnecté·e. La partie reprend automatiquement à son retour (abandon après 60 secondes d'absence).`}
        </div>
      )}
      {manifest.timing === "turn-based" && snap.awaiting.length > 0 && (
        <p className="text-sm text-muted">
          {snap.awaiting.includes(myId) ? "À toi de jouer." : `En attente de ${partner?.displayName}. Tu peux fermer l'application : la partie est sauvegardée.`}
        </p>
      )}

      <div className="relative">
        {Board ? (
          <Board
            view={snap.view}
            me={{ userId: myId, seat: meM.seat, role: meM.role }}
            members={snap.members}
            sendAction={session.sendAction}
            actionError={session.actionError}
            clearActionError={session.clearActionError}
            events={session.events}
            paused={snap.status === "paused"}
            serverNow={session.serverNow}
          />
        ) : (
          <ErrorBox message="Interface de jeu indisponible." />
        )}
        {floating && (
          <span key={floating.at} className="pop pointer-events-none absolute top-2 right-2 rounded-full bg-panel-2 px-3 py-1 text-3xl shadow-xl" aria-live="polite">
            {floating.emoji}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" aria-label="Réactions rapides">
          {REACTIONS.map((r) => (
            <button key={r} onClick={() => session.react(r)} className="h-10 w-10 rounded-full bg-panel-2 text-lg hover:bg-line" aria-label={`Envoyer ${r}`}>
              {r}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setShowChat((v) => !v)} aria-expanded={showChat}>
            {showChat ? "Masquer le chat" : "Chat"}
          </Button>
          <Button variant="danger" size="sm" onClick={() => setConfirmForfeit(true)}>
            Abandonner
          </Button>
        </div>
      </div>
      {showChat && (
        <Panel>
          <ChatPanel compact />
        </Panel>
      )}
      <Modal open={confirmForfeit} onClose={() => setConfirmForfeit(false)} title="Abandonner la partie ?">
        <p className="text-sm text-muted">{manifest.relation === "coop" ? "La mission sera comptée comme échouée pour vous deux." : `${partner?.displayName} remportera la partie.`} Tu ne gagneras pas d'expérience.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmForfeit(false)}>
            Continuer à jouer
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              setConfirmForfeit(false);
              await session.forfeit();
            }}
          >
            Abandonner
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// ───────────────────────── Results ─────────────────────────

function Results({ snap, manifest, myId, session }: { snap: Snapshot; manifest: GameManifest; myId: string; session: SessionApi }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBoard, setShowBoard] = useState(false);
  const o = snap.outcome;
  const r = snap.result;
  const meM = snap.members.find((x) => x.userId === myId)!;
  const partner = snap.members.find((x) => x.userId !== myId);
  const Board = BOARDS[snap.gameId];

  let headline = "";
  let tone: "ok" | "danger" | "tide" = "tide";
  if (o) {
    if (o.relation === "coop") {
      headline = o.success ? "Mission réussie, ensemble." : "Mission échouée. Une autre tentative ?";
      tone = o.success ? "ok" : "danger";
    } else if (o.winnerId === null) headline = "Égalité parfaite.";
    else if (o.winnerId === myId) {
      headline = "Victoire !";
      tone = "ok";
    } else headline = `Victoire de ${partner?.displayName}.`;
  }

  async function newLobby(kind: "rematch") {
    setBusy(kind);
    setError(null);
    try {
      const res = await api<{ sessionId: string }>("/api/sessions", { body: { gameId: snap.gameId, mode: snap.mode, rematchOf: snap.sessionId } });
      router.push(`/play/session/${res.sessionId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-col gap-4">
        <div>
          <p className={clsx("font-display text-3xl font-bold", tone === "ok" ? "text-ok" : tone === "danger" ? "text-ember" : "text-ink")}>{headline}</p>
          {o && <p className="mt-1 text-muted">{o.forfeitedBy ? `Abandon de ${snap.members.find((x) => x.userId === o.forfeitedBy)?.displayName ?? "?"}.` : o.reason}</p>}
        </div>
        {o && (
          <dl className="grid grid-cols-2 gap-3">
            {snap.members.map((mem) => (
              <div key={mem.userId} className="rounded-2xl bg-abyss-2 p-4" style={{ boxShadow: `inset 0 3px 0 ${SEAT_COLORS[mem.seat]}` }}>
                <dt className="text-sm text-muted">{mem.userId === myId ? "Toi" : mem.displayName}</dt>
                <dd className="font-display text-3xl font-semibold">{o.scores[mem.userId] ?? 0}</dd>
              </div>
            ))}
          </dl>
        )}
        {o && o.highlights.length > 0 && (
          <div>
            <h2 className="mb-2 font-semibold">Moments remarquables</h2>
            <ul className="space-y-1 text-sm text-muted">
              {o.highlights.map((h) => (
                <li key={h}>✦ {h}</li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      {r && (
        <Panel>
          <SectionTitle>Récompenses</SectionTitle>
          <ul className="flex flex-wrap gap-2">
            <li>
              <Chip tone="ion">+{r.players.find((p) => p.playerId === myId)?.xp ?? 0} XP pour toi</Chip>
            </li>
            <li>
              <Chip tone="tide">+{r.duoXp} XP de duo</Chip>
            </li>
            <li>
              <Chip tone="gold">+{r.duoCoins} DuoCoins</Chip>
            </li>
            {r.material.amount > 0 && (
              <li>
                <Chip tone="ember">
                  {MATERIALS[r.material.id as MaterialId].glyph} +{r.material.amount} {MATERIALS[r.material.id as MaterialId].name}
                </Chip>
              </li>
            )}
          </ul>
          {r.unlockedAchievements.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-2 text-sm font-semibold">Trophées débloqués</h3>
              <ul className="flex flex-wrap gap-2">
                {r.unlockedAchievements.map((id) => {
                  const a = ACHIEVEMENTS.find((x) => x.id === id);
                  return (
                    <li key={id}>
                      <Chip tone="gold">
                        {a?.glyph} {a?.name}
                      </Chip>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <p className="mt-3 text-xs text-faint">Récompenses calculées et enregistrées par le serveur, une seule fois par partie.</p>
        </Panel>
      )}

      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="duo" onClick={() => newLobby("rematch")} loading={busy === "rematch"}>
          {manifest.relation === "coop" ? "Rejouer ensemble" : "Revanche"}
        </Button>
        <ButtonLink href="/play" variant="secondary">
          Nouvelle partie
        </ButtonLink>
        <ButtonLink href="/world" variant="ghost">
          Retour à notre monde
        </ButtonLink>
        {snap.view && Board && (
          <Button variant="ghost" onClick={() => setShowBoard((v) => !v)}>
            {showBoard ? "Masquer le plateau final" : "Voir le plateau final"}
          </Button>
        )}
      </div>
      {showBoard && snap.view && Board && (
        <Board
          view={snap.view}
          me={{ userId: myId, seat: meM.seat, role: meM.role }}
          members={snap.members}
          sendAction={async () => undefined}
          actionError={null}
          clearActionError={() => undefined}
          events={[]}
          paused={false}
          serverNow={session.serverNow}
        />
      )}
    </div>
  );
}
