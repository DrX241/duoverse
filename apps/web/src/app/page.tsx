"use client";
import Link from "next/link";
import useSWR from "swr";
import { getGame } from "@duoverse/engine";
import { useDuo, useMe } from "@/lib/hooks";
import { timeAgo } from "@/lib/format";
import { Avatar, ButtonLink, Chip, EmptyState, ErrorBox, Loading, Panel, SectionTitle } from "@/components/ui";
import { InvitePanel } from "@/components/InvitePanel";
import { GameRoulette } from "@/components/GameRoulette";
import { DuoProgress } from "@/components/DuoProgress";

interface OpenSession {
  id: string;
  gameId: string;
  status: string;
  lastActivityAt: string;
  invitedByPartner: boolean;
  myReady: boolean;
}

export default function Home() {
  const { data: me } = useMe();
  const { data, error, isLoading, mutate } = useDuo();
  const { data: sessions } = useSWR<{ sessions: OpenSession[] }>(data?.duo ? "/api/sessions" : null, { refreshInterval: 15_000 });

  if (isLoading || !me) return <Loading />;
  if (error) return <ErrorBox message={error.message} onRetry={() => mutate()} />;

  const duo = data?.duo;
  if (!duo)
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="font-display text-2xl font-bold">Il manque ton duo</h1>
          <p className="mt-1 max-w-prose text-muted">DUOVERSE se joue à deux. Invite ton ou ta partenaire : une fois l'invitation acceptée, vous partagerez une île, une discussion et tous vos jeux.</p>
        </div>
        <InvitePanel />
      </div>
    );

  const meMember = duo.members.find((m) => m.userId === me.user.id)!;
  const partner = duo.members.find((m) => m.userId !== me.user.id)!;
  const invites = sessions?.sessions.filter((s) => s.invitedByPartner) ?? [];
  const ongoing = sessions?.sessions.filter((s) => !s.invitedByPartner) ?? [];

  return (
    <div className="flex flex-col gap-6">
      {/* The duo seam: the signature element. */}
      <section aria-label="Votre duo" className="relative overflow-hidden rounded-[1.75rem] border border-line bg-panel/60 px-5 py-6 sm:px-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <span className="orb-a">
              <Avatar avatar={meMember.avatar} size={72} ring="#8b6cff" />
            </span>
            <span className="max-w-[9rem] truncate text-sm font-semibold">{meMember.displayName}</span>
            <span className="text-xs text-muted">Niveau {meMember.level.level}</span>
          </div>
          <div className="flex flex-1 flex-col items-center gap-3">
            <p className="text-center font-display text-base font-semibold sm:text-xl">
              {duo.emblem} {duo.name}
            </p>
            <ButtonLink href="/play" variant="duo" className="h-12 px-6">
              Jouer maintenant
            </ButtonLink>
          </div>
          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <span className="orb-b">
              <Avatar avatar={partner.avatar} size={72} ring="#ff7a5c" online={partner.online} />
            </span>
            <span className="max-w-[9rem] truncate text-sm font-semibold">{partner.displayName}</span>
            <span className="text-xs text-muted">{partner.online === null ? "Présence masquée" : partner.online ? "Disponible" : "Hors ligne"}</span>
          </div>
        </div>
      </section>

      {invites.length > 0 && (
        <Panel className="border-ember/50">
          <SectionTitle>Invitations reçues</SectionTitle>
          <ul className="flex flex-col gap-2">
            {invites.map((s) => (
              <li key={s.id}>
                <Link href={`/play/session/${s.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-abyss-2 px-4 py-3 hover:bg-panel-2">
                  <span>
                    <span className="font-semibold">{partner.displayName}</span> t'invite à <span className="font-semibold">{getGame(s.gameId)?.manifest.name}</span>
                  </span>
                  <Chip tone="ember">Rejoindre</Chip>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel>
          <SectionTitle>Que faire maintenant ?</SectionTitle>
          <GameRoulette />
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel>
            <SectionTitle action={<Link href="/duo" className="text-sm text-tide">Détails</Link>}>Progression du duo</SectionTitle>
            <DuoProgress duo={duo} />
          </Panel>
          <Panel>
            <SectionTitle>Parties en cours</SectionTitle>
            {ongoing.length === 0 ? (
              <p className="text-sm text-muted">Aucune partie en cours. Les parties asynchrones apparaîtront ici et vous attendront.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {ongoing.map((s) => (
                  <li key={s.id}>
                    <Link href={`/play/session/${s.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-abyss-2 px-4 py-3 hover:bg-panel-2">
                      <span className="font-semibold">{getGame(s.gameId)?.manifest.name}</span>
                      <span className="text-xs text-muted">
                        {s.status === "lobby" ? "Salon" : s.status === "paused" ? "En pause" : "En cours"} • {timeAgo(s.lastActivityAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <SectionTitle action={<Link href="/world" className="text-sm text-tide">Ouvrir</Link>}>Notre monde</SectionTitle>
          <p className="text-sm text-muted">Dépensez vos {duo.coins} DuoCoins pour agrandir votre île. Les changements de l'un apparaissent en direct chez l'autre.</p>
        </Panel>
        <Panel>
          <SectionTitle action={<Link href="/duo#trophees" className="text-sm text-tide">Tous</Link>}>Derniers trophées</SectionTitle>
          {duo.achievements.length === 0 ? (
            <EmptyState glyph="🏆" title="Aucun trophée pour l'instant">Terminez votre première partie pour débloquer « Premier pas ».</EmptyState>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {duo.achievements.slice(0, 4).map((a) => (
                <li key={a.id}>
                  <Chip tone="gold">
                    {a.glyph} {a.name}
                  </Chip>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel>
        <SectionTitle>Événements</SectionTitle>
        <p className="text-sm text-muted">Les Portal Events reliant plusieurs univers arriveront dans une prochaine version. Aucun événement n'est actif pour le moment.</p>
      </Panel>
    </div>
  );
}
