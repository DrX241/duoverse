"use client";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { getGame } from "@duoverse/engine";
import { api } from "@/lib/api";
import { useDuo } from "@/lib/hooks";
import { CATEGORY_LABELS, MODE_LABELS, UNIVERSES } from "@/games/registry";
import { Button, ButtonLink, Chip, ErrorBox, NotYet, Panel, SectionTitle } from "@/components/ui";
import { GameArt } from "@/components/GameArt";

export default function GameSheet({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = use(params);
  const router = useRouter();
  const def = getGame(gameId);
  const { data: duo } = useDuo();
  const { data: catalog } = useSWR<{ games: { id: string; progress: { played: number; best: number; wins: number } }[] }>("/api/games");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!def) return <ErrorBox message="Ce jeu n'existe pas." />;
  const m = def.manifest;
  const progress = catalog?.games.find((g) => g.id === gameId)?.progress;
  const playableModes = m.modes.filter((x) => x === "duo-realtime" || x === "duo-async");

  async function launch(mode: string) {
    setBusy(mode);
    setError(null);
    try {
      const r = await api<{ sessionId: string }>("/api/sessions", { body: { gameId, mode } });
      router.push(`/play/session/${r.sessionId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-hidden rounded-[var(--radius-panel)]">
        <GameArt game={m} tall />
      </div>
      <div>
        <p className="text-sm text-muted">
          Univers {UNIVERSES[m.universe].name}
        </p>
        <h1 className="font-display text-3xl">{m.name}</h1>
        <p className="mt-2 max-w-prose text-muted">{m.description}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Chip tone={m.relation === "coop" ? "tide" : "ember"}>{m.relation === "coop" ? "Coopératif" : "Compétitif"}</Chip>
          <Chip>
            {m.durationMinutes[0]} à {m.durationMinutes[1]} min
          </Chip>
          <Chip>Difficulté {"●".repeat(m.difficulty)}{"○".repeat(3 - m.difficulty)}</Chip>
          <Chip>2 joueurs</Chip>
          {m.categories.map((c) => (
            <Chip key={c}>{CATEGORY_LABELS[c]}</Chip>
          ))}
        </div>
      </div>

      <Panel>
        <SectionTitle>Lancer une partie</SectionTitle>
        {!duo?.duo ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted">Il faut un duo pour jouer : invite ton ou ta partenaire.</p>
            <ButtonLink href="/">Former mon duo</ButtonLink>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {playableModes.map((mode) => (
                <Button key={mode} size="lg" variant={mode === "duo-realtime" ? "primary" : "secondary"} onClick={() => launch(mode)} loading={busy === mode}>
                  Jouer {(MODE_LABELS[mode] ?? mode).toLowerCase()}
                </Button>
              ))}
            </div>
            <p className="text-sm text-muted">Ton ou ta partenaire reçoit une invitation et vous vous retrouvez dans le salon.</p>
            <ul className="text-sm text-faint">
              {m.startRequirements.map((r) => (
                <li key={r}>• {r}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <NotYet>Entraînement solo</NotYet>
              <NotYet>Même appareil</NotYet>
              <NotYet>2 contre 2</NotYet>
            </div>
            {error && <ErrorBox message={error} />}
          </div>
        )}
      </Panel>

      <div className="grid gap-6 md:grid-cols-[1.5fr_1fr]">
        <Panel>
          <SectionTitle>Règles</SectionTitle>
          <ol className="list-decimal space-y-2 pl-5 text-[15px] text-ink/90">
            {m.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ol>
          {m.roles.length > 0 && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {m.roles.map((r) => (
                <div key={r.id} className="rounded-xl bg-abyss-2 p-3">
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-sm text-muted">{r.description}</p>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel>
          <SectionTitle>Votre progression</SectionTitle>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-abyss-2 p-3">
              <dt className="text-xs text-muted">Parties</dt>
              <dd className="font-display text-xl font-semibold">{progress?.played ?? 0}</dd>
            </div>
            <div className="rounded-xl bg-abyss-2 p-3">
              <dt className="text-xs text-muted">{m.relation === "coop" ? "Réussites" : "Mes victoires"}</dt>
              <dd className="font-display text-xl font-semibold">{progress?.wins ?? 0}</dd>
            </div>
            <div className="rounded-xl bg-abyss-2 p-3">
              <dt className="text-xs text-muted">Meilleur score</dt>
              <dd className="font-display text-xl font-semibold">{progress?.best ?? 0}</dd>
            </div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}
