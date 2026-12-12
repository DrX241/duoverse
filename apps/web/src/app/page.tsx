"use client";
import clsx from "clsx";
import Link from "next/link";
import useSWR from "swr";
import { getGame, listManifests } from "@duoverse/engine";
import { useDuo, useMe, type DuoDTO } from "@/lib/hooks";
import { timeAgo } from "@/lib/format";
import { ErrorBox, Loading } from "@/components/ui";
import { InvitePanel } from "@/components/InvitePanel";
import { COVERS, modesText } from "@/games/meta";

interface OpenSession {
  id: string;
  gameId: string;
  status: string;
  lastActivityAt: string;
  invitedByPartner: boolean;
  myReady: boolean;
}

const DAY_LETTERS = ["L", "M", "M", "J", "V", "S", "D"];
const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const STATUS_LABELS: Record<string, string> = { lobby: "en salon", paused: "en pause", active: "en cours" };

const gameName = (id: string) => getGame(id)?.manifest.name ?? id;
const initial = (name: string) => name.trim().charAt(0).toUpperCase() || "?";

/** Same suggestion for both players on a given day. */
function gameOfTheDay() {
  const games = listManifests();
  const day = Math.floor(Date.now() / 86_400_000);
  return games[day % games.length]!;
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
      <div className="flex flex-col gap-4">
        <div className="rounded-[var(--radius-panel)] bg-panel p-6">
          <h1 className="font-display text-[1.75rem] leading-tight">Invite ton duo</h1>
          <p className="mt-2 text-muted">DUOVERSE se joue à deux, chacun sur son téléphone. Une fois l'invitation acceptée, vous partagez vos jeux, une île et une discussion.</p>
        </div>
        <InvitePanel />
      </div>
    );

  const meMember = duo.members.find((m) => m.userId === me.user.id)!;
  const partner = duo.members.find((m) => m.userId !== me.user.id)!;
  const invites = sessions?.sessions.filter((s) => s.invitedByPartner) ?? [];
  const ongoing = sessions?.sessions.filter((s) => !s.invitedByPartner) ?? [];
  const daily = gameOfTheDay();
  const dailyCover = COVERS[daily.id];

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3.5">
      <Hero meName={meMember.displayName} partnerName={partner.displayName} partnerOnline={partner.online} invite={invites[0]} resume={ongoing[0]} coins={duo.coins} />

      {invites.length > 1 && (
        <section aria-label="Autres invitations" className="flex flex-col gap-2 rounded-[var(--radius-panel)] bg-panel p-4">
          {invites.slice(1).map((s) => (
            <Link key={s.id} href={`/play/session/${s.id}`} className="press flex items-center justify-between gap-3 rounded-2xl bg-abyss px-4 py-3.5 font-bold">
              <span>
                {partner.displayName} t'invite à {gameName(s.gameId)}
              </span>
              <span className="text-sm text-ember-ink">Rejoindre</span>
            </Link>
          ))}
        </section>
      )}

      <Streak streak={duo.streak} />

      <Link
        href={`/play/${daily.id}`}
        className="press flex items-center justify-between gap-4 rounded-[var(--radius-panel)] px-5 py-5"
        style={{ background: dailyCover?.bg, color: dailyCover?.fg }}
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px] font-bold">Jeu du jour</span>
          <span className="font-display text-xl leading-tight">{daily.name}</span>
          <span className="text-sm">
            {modesText(daily.modes)}, {daily.durationMinutes[0]} à {daily.durationMinutes[1]} min
          </span>
        </span>
        <svg width="52" height="52" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
          <path d={dailyCover?.icon} />
        </svg>
      </Link>

      {ongoing.length > 1 && (
        <section aria-label="Parties en cours" className="rounded-[var(--radius-panel)] bg-panel p-4">
          <h2 className="mb-2 px-1 text-base font-extrabold">Parties en cours</h2>
          <ul className="flex flex-col gap-2">
            {ongoing.map((s) => (
              <li key={s.id}>
                <Link href={`/play/session/${s.id}`} className="press flex items-center justify-between gap-3 rounded-2xl bg-abyss px-4 py-3.5">
                  <span className="font-bold">{gameName(s.gameId)}</span>
                  <span className="text-sm text-muted">
                    {STATUS_LABELS[s.status] ?? s.status}, {timeAgo(s.lastActivityAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <DuoLevel duo={duo} />
    </div>
  );
}

function Hero({
  meName,
  partnerName,
  partnerOnline,
  invite,
  resume,
  coins,
}: {
  meName: string;
  partnerName: string;
  partnerOnline: boolean | null;
  invite?: OpenSession;
  resume?: OpenSession;
  coins: number;
}) {
  let title: string;
  let text: string;
  let cta: { href: string; label: string; hidden?: string };
  if (invite) {
    title = `${partnerName} t'attend`;
    text = `Invitation à ${gameName(invite.gameId)}, ${timeAgo(invite.lastActivityAt)}.`;
    cta = { href: `/play/session/${invite.id}`, label: "Rejoindre", hidden: ` : ${partnerName} t'invite à ${gameName(invite.gameId)}` };
  } else if (resume) {
    title = "Partie en cours";
    text = `${gameName(resume.gameId)}, ${STATUS_LABELS[resume.status] ?? resume.status}, ${timeAgo(resume.lastActivityAt)}.`;
    cta = { href: `/play/session/${resume.id}`, label: "Reprendre la partie" };
  } else {
    title = partnerOnline ? `${partnerName} est en ligne` : "Lancez une partie";
    text = partnerOnline
      ? `Choisis un jeu : ${partnerName} reçoit l'invitation tout de suite.`
      : `${partnerName} recevra une notification. Les jeux à votre rythme se jouent chacun quand il peut.`;
    cta = { href: "/play", label: "Choisir un jeu" };
  }

  return (
    <section aria-label="Votre duo" className="rounded-[2rem] bg-panel px-5 pt-5 pb-5">
      <div className="flex items-start justify-between">
        <div className="relative h-36 w-52" aria-hidden>
          <span className="absolute top-0 left-0 grid h-36 w-36 place-items-center rounded-full bg-ion text-4xl font-black text-white">
            <span className="-translate-x-4 -translate-y-1">{initial(meName)}</span>
          </span>
          <span className="absolute top-6 left-[5.5rem] grid h-28 w-28 place-items-center rounded-[1.75rem] bg-ember text-3xl font-black text-ink mix-blend-multiply">
            <span className="translate-x-4 translate-y-2">{initial(partnerName)}</span>
          </span>
        </div>
        <Link href="/world" className="press flex items-center gap-1.5 rounded-full bg-abyss px-3.5 py-2 text-[15px] font-extrabold" aria-label={`${coins} étincelles, ouvrir notre monde`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden>
            <path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l3.5 3.5M15.5 15.5 19 19M19 5l-3.5 3.5M8.5 15.5 5 19" />
          </svg>
          {coins}
        </Link>
      </div>
      <h1 className="font-display mt-5 text-[2rem] leading-[1.05]">{title}</h1>
      <p className="mt-2 text-base leading-snug text-muted">{text}</p>
      <Link href={cta.href} className="press mt-5 flex h-14 items-center justify-center rounded-full bg-ink text-[17px] font-extrabold text-white">
        {cta.label}
        {cta.hidden && <span className="sr-only">{cta.hidden}</span>}
      </Link>
    </section>
  );
}

function Streak({ streak }: { streak: DuoDTO["streak"] }) {
  const headline =
    streak.current === 0 ? "Pas de série en cours" : streak.current === 1 ? "1 jour de jeu" : `${streak.current} jours d'affilée`;
  const hint =
    streak.current > 0 && !streak.playedToday
      ? "Terminez une partie aujourd'hui pour garder la série."
      : streak.current === 0
        ? "Terminez une partie aujourd'hui pour en commencer une."
        : null;
  return (
    <section aria-label="Série de jours" className="rounded-[var(--radius-panel)] bg-panel px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-extrabold">{headline}</h2>
        {streak.best > 0 && <span className="text-sm text-muted">Record : {streak.best}</span>}
      </div>
      <ol className="mt-3.5 flex items-end justify-between" aria-label="Cette semaine">
        {streak.week.map((played, i) => {
          const today = i === streak.todayIndex;
          return (
            <li key={i} className="flex w-9 flex-col items-center gap-1.5">
              <span
                className={clsx("rounded-full", today ? "h-[22px] w-[22px]" : "h-3.5 w-3.5", played ? (today ? "bg-ember" : "bg-ink") : today ? "bg-ember/30" : "bg-abyss-2")}
                aria-hidden
              />
              <span className={clsx("text-xs font-bold", today ? "text-ink" : "text-muted")}>
                {DAY_LETTERS[i]}
                <span className="sr-only">
                  {" "}
                  {DAY_NAMES[i]} : {played ? "partie terminée" : "pas de partie"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      {hint && <p className="mt-3 text-sm text-muted">{hint}</p>}
    </section>
  );
}

function DuoLevel({ duo }: { duo: DuoDTO }) {
  const pct = duo.level.needed > 0 ? Math.min(100, Math.round((duo.level.into / duo.level.needed) * 100)) : 0;
  return (
    <Link href="/duo" className="press flex flex-col gap-3 rounded-[var(--radius-panel)] bg-panel px-5 py-4">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[17px] font-extrabold">Niveau {duo.level.level} du duo</span>
        <span className="text-sm text-muted">
          {duo.level.into} / {duo.level.needed} XP
        </span>
      </span>
      <span className="flex h-3 gap-[3px] overflow-hidden rounded-full bg-abyss-2" role="progressbar" aria-valuemin={0} aria-valuemax={duo.level.needed} aria-valuenow={duo.level.into} aria-label="Progression du duo">
        <span className="h-full rounded-full bg-ion" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-sm text-muted">
        {duo.achievements.length === 0 ? "Aucun trophée pour l'instant." : `${duo.achievements.length} trophée${duo.achievements.length > 1 ? "s" : ""} débloqué${duo.achievements.length > 1 ? "s" : ""}.`}
      </span>
    </Link>
  );
}
