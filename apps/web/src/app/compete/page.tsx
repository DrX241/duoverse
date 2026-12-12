"use client";
import useSWR from "swr";
import { getGame } from "@duoverse/engine";
import { useDuo, useMe } from "@/lib/hooks";
import { SEAT_COLORS, timeAgo } from "@/lib/format";
import { EmptyState, ErrorBox, Loading, NotYet, Panel, SectionTitle } from "@/components/ui";

interface Stats {
  totalGames: number;
  rivalry: { wins: Record<string, number>; draws: number; revenges: number; currentStreak: { userId: string | null; count: number } };
  coop: { total: number; success: number };
  perGame: Record<string, { played: number; coopSuccess: number; wins: Record<string, number>; best: number }>;
}

export default function Compete() {
  const { data: me } = useMe();
  const { data: duo } = useDuo();
  const { data, error, isLoading, mutate } = useSWR<Stats>(duo?.duo ? "/api/duo/stats" : null);
  const { data: hist } = useSWR<{ history: any[] }>(duo?.duo ? "/api/sessions/history" : null);
  if (!duo || (duo.duo && isLoading)) return <Loading />;
  if (!duo.duo) return <ErrorBox message="Formez votre duo pour accéder aux compétitions." />;
  if (error || !data) return <ErrorBox message={error?.message ?? "Erreur"} onRetry={() => mutate()} />;

  const members = duo.duo.members;
  const mine = members.find((m) => m.userId === me?.user.id)!;
  const partner = members.find((m) => m.userId !== me?.user.id)!;
  const wa = data.rivalry.wins[mine.userId] ?? 0;
  const wb = data.rivalry.wins[partner.userId] ?? 0;
  const total = wa + wb + data.rivalry.draws;
  const streakName = data.rivalry.currentStreak.userId ? members.find((m) => m.userId === data.rivalry.currentStreak.userId)?.displayName : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Compétitions</h1>
        <p className="mt-1 text-muted">Votre rivalité amicale, en chiffres. Ce sont des statistiques de jeu, pas une mesure de votre couple.</p>
      </div>

      <Panel>
        <SectionTitle>Rivalry Meter</SectionTitle>
        {total === 0 ? (
          <EmptyState glyph="⚔️" title="Pas encore de duel">
            Lancez une partie de Color Clash ou de Hidden Orders pour démarrer le compteur.
          </EmptyState>
        ) : (
          <>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-sm text-muted">{mine.displayName}</p>
                <p className="font-display text-4xl font-bold" style={{ color: SEAT_COLORS[0] }}>
                  {wa}
                </p>
              </div>
              <p className="pb-2 text-sm text-faint">{data.rivalry.draws} égalité(s)</p>
              <div className="text-right">
                <p className="text-sm text-muted">{partner.displayName}</p>
                <p className="font-display text-4xl font-bold" style={{ color: SEAT_COLORS[1] }}>
                  {wb}
                </p>
              </div>
            </div>
            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-abyss-2" aria-hidden>
              <div style={{ width: `${(wa / total) * 100}%`, background: SEAT_COLORS[0] }} />
              <div style={{ width: `${(data.rivalry.draws / total) * 100}%` }} className="bg-line" />
              <div style={{ width: `${(wb / total) * 100}%`, background: SEAT_COLORS[1] }} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-xl bg-abyss-2 p-3">
                <dt className="text-muted">Revanches réussies</dt>
                <dd className="font-display text-xl font-semibold">{data.rivalry.revenges}</dd>
              </div>
              <div className="rounded-xl bg-abyss-2 p-3">
                <dt className="text-muted">Série en cours</dt>
                <dd className="font-display text-xl font-semibold">{streakName ? `${data.rivalry.currentStreak.count} • ${streakName}` : "—"}</dd>
              </div>
              <div className="rounded-xl bg-abyss-2 p-3">
                <dt className="text-muted">Missions coop réussies</dt>
                <dd className="font-display text-xl font-semibold">
                  {data.coop.success}/{data.coop.total}
                </dd>
              </div>
            </dl>
          </>
        )}
      </Panel>

      <Panel>
        <SectionTitle>Records par jeu</SectionTitle>
        {Object.keys(data.perGame).length === 0 ? (
          <p className="text-sm text-muted">Vos records apparaîtront après vos premières parties.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {Object.entries(data.perGame).map(([gameId, g]) => (
              <li key={gameId} className="rounded-xl bg-abyss-2 p-3">
                <p className="font-semibold">{getGame(gameId)?.manifest.name ?? gameId}</p>
                <p className="text-sm text-muted">
                  {g.played} partie(s) • meilleur score {g.best}
                  {g.coopSuccess > 0 && ` • ${g.coopSuccess} réussite(s)`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel>
        <SectionTitle>Historique</SectionTitle>
        {!hist?.history.length ? (
          <p className="text-sm text-muted">Aucune partie terminée pour l'instant.</p>
        ) : (
          <ul className="divide-y divide-line/60">
            {hist.history.map((h) => (
              <li key={h.sessionId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <a href={`/play/session/${h.sessionId}`} className="font-medium hover:text-tide">
                  {getGame(h.gameId)?.manifest.name}
                </a>
                <span className="text-muted">
                  {h.outcome.relation === "coop" ? (h.success ? "Réussite" : "Échec") : h.winnerId === null ? "Égalité" : `Victoire de ${members.find((m) => m.userId === h.winnerId)?.displayName ?? "?"}`} • {timeAgo(h.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <section className="rounded-2xl border border-dashed border-line p-5">
        <h2 className="font-semibold">Affronter d'autres duos</h2>
        <p className="mt-1 text-sm text-muted">Le matchmaking 2 contre 2, les tournois, les saisons et les classements sont prévus pour la phase 3. Ils ne sont pas encore disponibles.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <NotYet>Match rapide 2v2</NotYet>
          <NotYet>Tournois</NotYet>
          <NotYet>Classement mondial</NotYet>
          <NotYet>Classement entre amis</NotYet>
          <NotYet>Saisons</NotYet>
          <NotYet>Défis quotidiens</NotYet>
        </div>
      </section>
    </div>
  );
}
