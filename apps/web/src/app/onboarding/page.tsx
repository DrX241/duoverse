"use client";
import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { api } from "@/lib/api";
import { useDuo, useMe } from "@/lib/hooks";
import { AvatarEditor } from "@/components/AvatarEditor";
import { InvitePanel } from "@/components/InvitePanel";
import { Button, ButtonLink, ErrorBox, Field, Loading, Panel } from "@/components/ui";
import { Logo } from "@/components/Logo";

const STEPS = ["avatar", "invite", "identity", "world", "first-game"] as const;
type Step = (typeof STEPS)[number];
const LABELS: Record<Step, string> = { avatar: "Avatar", invite: "Invitation", identity: "Votre duo", world: "Votre île", "first-game": "Première partie" };

export default function OnboardingPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Onboarding />
    </Suspense>
  );
}

function Onboarding() {
  const params = useSearchParams();
  const router = useRouter();
  const { data: me } = useMe();
  const { data: duo } = useDuo();
  const step = (STEPS.includes(params.get("step") as Step) ? params.get("step") : "avatar") as Step;
  const go = (s: Step) => router.replace(`/onboarding?step=${s}`);

  // The duo appears (partner accepted) while waiting on the invite step: move on.
  useEffect(() => {
    if (step === "invite" && duo?.duo) go("identity");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, duo?.duo]);

  if (!me) return <Loading />;
  const index = STEPS.indexOf(step);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Logo small />
        <ButtonLink href="/" variant="ghost" className="h-9 text-sm">
          Passer
        </ButtonLink>
      </div>
      <ol className="flex gap-1.5" aria-label="Étapes">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <span className={clsx("block h-1.5 rounded-full", i <= index ? "bg-tide" : "bg-line")} />
            <span className={clsx("mt-1 hidden text-xs sm:block", i === index ? "text-ink" : "text-faint")} aria-current={i === index ? "step" : undefined}>
              {LABELS[s]}
            </span>
          </li>
        ))}
      </ol>

      {step === "avatar" && (
        <section>
          <h1 className="font-display text-2xl font-bold">Bienvenue, {me.user.displayName}</h1>
          <p className="mt-1 mb-5 text-muted">Commence par ton avatar. Il te représente dans toutes les parties et sur votre île.</p>
          <Panel>
            <AvatarEditor initial={me.user.avatar} cta="Continuer" onSaved={() => go(duo?.duo ? "identity" : "invite")} />
          </Panel>
        </section>
      )}

      {step === "invite" && (
        <section>
          <h1 className="font-display text-2xl font-bold">Invite ton ou ta partenaire</h1>
          <p className="mt-1 mb-5 text-muted">Chacun joue sur son propre appareil, ici ou à l'autre bout du monde. Le duo n'existe que si vous l'acceptez tous les deux.</p>
          <InvitePanel />
        </section>
      )}

      {step === "identity" && <Identity onDone={() => go("world")} />}

      {step === "world" && (
        <section>
          <h1 className="font-display text-2xl font-bold">Votre île vous attend</h1>
          <p className="mt-1 mb-5 text-muted">
            Chaque partie rapporte des DuoCoins et des matériaux. Dépensez-les ensemble pour construire votre île : maison, jardin, salle des trophées… Certains bâtiments demandent des ressources des quatre univers et la contribution de vous deux.
          </p>
          <Panel className="grid grid-cols-6 gap-1 text-center text-2xl" as="div">
            {["🌊", "🌴", "🏠", "🌷", "🌊", "🌊", "🌊", "🪨", "🌳", "⛲", "🏮", "🌊", "🌊", "🌊", "🔭", "🌲", "🌊", "🌊"].map((g, i) => (
              <span key={i} aria-hidden className={g === "🌊" ? "opacity-30" : ""}>
                {g}
              </span>
            ))}
          </Panel>
          <p className="mt-3 text-sm text-faint">Vous commencez avec 150 DuoCoins. Personne n'est pénalisé si vous ne jouez pas tous les jours.</p>
          <Button className="mt-5" onClick={() => go("first-game")}>
            Continuer
          </Button>
        </section>
      )}

      {step === "first-game" && <FirstGame />}
    </div>
  );
}

function Identity({ onDone }: { onDone: () => void }) {
  const { data } = useDuo();
  const { mutate } = useSWRConfig();
  const [name, setName] = useState("");
  const [emblem, setEmblem] = useState("✦");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data?.duo) {
      setName(data.duo.name);
      setEmblem(data.duo.emblem);
    }
  }, [data?.duo]);
  if (!data) return <Loading />;
  if (!data.duo)
    return (
      <Panel>
        <p>Votre duo n'est pas encore formé.</p>
        <ButtonLink href="/onboarding?step=invite" className="mt-3">
          Inviter mon ou ma partenaire
        </ButtonLink>
      </Panel>
    );
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/duo", { method: "PATCH", body: { name, emblem } });
      await mutate("/api/duo");
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <section>
      <h1 className="font-display text-2xl font-bold">Votre duo est formé</h1>
      <p className="mt-1 mb-5 text-muted">Donnez-lui un nom et un emblème. Vous pourrez les changer à tout moment, l'un comme l'autre.</p>
      <Panel className="flex flex-col gap-4">
        <Field label="Nom du duo" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Emblème</legend>
          <div className="flex flex-wrap gap-2">
            {["✦", "☄️", "🌗", "⚡", "🪐", "🔥", "🌊", "🎲", "🗝️", "🛸"].map((e) => (
              <button key={e} type="button" onClick={() => setEmblem(e)} aria-pressed={emblem === e} className={clsx("h-11 w-11 rounded-xl text-xl", emblem === e ? "bg-panel-2 ring-2 ring-tide" : "bg-abyss-2")}>
                {e}
              </button>
            ))}
          </div>
        </fieldset>
        {error && <ErrorBox message={error} />}
        <Button onClick={save} loading={busy}>
          Continuer
        </Button>
      </Panel>
    </section>
  );
}

function FirstGame() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start() {
    setBusy(true);
    try {
      const r = await api<{ sessionId: string }>("/api/sessions", { body: { gameId: "blind-and-guide", mode: "duo-realtime" } });
      router.push(`/play/session/${r.sessionId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <section>
      <h1 className="font-display text-2xl font-bold">Votre première partie</h1>
      <p className="mt-1 mb-5 text-muted">On vous conseille Blind & Guide : l'un explore un labyrinthe sans rien voir, l'autre voit toute la carte. Impossible de gagner sans se parler.</p>
      <Panel className="flex flex-col gap-3">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Connectez-vous en même temps, chacun sur votre appareil.</li>
          <li>Choisissez vos rôles dans le salon, puis indiquez que vous êtes prêts.</li>
          <li>Parlez-vous via le chat, un appel ou simplement à voix haute si vous êtes côte à côte.</li>
        </ul>
        {error && <ErrorBox message={error} />}
        <div className="flex flex-wrap gap-2">
          <Button variant="duo" onClick={start} loading={busy}>
            Ouvrir un salon Blind & Guide
          </Button>
          <ButtonLink href="/" variant="ghost">
            Plus tard
          </ButtonLink>
        </div>
      </Panel>
    </section>
  );
}
