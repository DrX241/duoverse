"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { ACHIEVEMENTS } from "@duoverse/engine";
import { api } from "@/lib/api";
import { useDuo, useMe } from "@/lib/hooks";
import { timeAgo } from "@/lib/format";
import { Avatar, Button, ButtonLink, ErrorBox, Field, Loading, Modal, Panel, SectionTitle } from "@/components/ui";
import { DuoProgress } from "@/components/DuoProgress";
import { InvitePanel } from "@/components/InvitePanel";

export default function DuoPage() {
  const { data: me } = useMe();
  const { data, error, isLoading, mutate } = useDuo();
  if (isLoading || !me) return <Loading />;
  if (error) return <ErrorBox message={error.message} onRetry={() => mutate()} />;
  const duo = data?.duo;
  if (!duo)
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-2xl font-bold">Notre duo</h1>
        <InvitePanel />
      </div>
    );
  const unlocked = new Set(duo.achievements.map((a) => a.id));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-panel-2 text-3xl" aria-hidden>
          {duo.emblem}
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold">{duo.name}</h1>
          <p className="text-sm text-muted">Ensemble depuis le {new Date(duo.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {duo.members.map((m) => (
          <Panel key={m.userId} className="flex items-center gap-4">
            <Avatar avatar={m.avatar} size={64} online={m.online} />
            <div className="min-w-0">
              <p className="font-semibold">
                {m.displayName} {m.userId === me.user.id && <span className="text-sm font-normal text-muted">(toi)</span>}
              </p>
              <p className="text-sm text-muted">Niveau {m.level.level}</p>
              {m.bio && <p className="mt-1 text-sm text-muted">{m.bio}</p>}
            </div>
          </Panel>
        ))}
      </div>

      <Panel>
        <SectionTitle>Progression commune</SectionTitle>
        <DuoProgress duo={duo} />
      </Panel>

      <Panel>
        <span id="trophees" />
        <SectionTitle>
          Trophées {unlocked.size}/{ACHIEVEMENTS.length}
        </SectionTitle>
        <ul className="grid gap-2 sm:grid-cols-2">
          {ACHIEVEMENTS.map((a) => {
            const got = duo.achievements.find((x) => x.id === a.id);
            return (
              <li key={a.id} className={got ? "flex gap-3 rounded-xl bg-gold/10 p-3" : "flex gap-3 rounded-xl bg-abyss-2 p-3 opacity-60"}>
                <span className="text-2xl" aria-hidden>
                  {got ? a.glyph : "◌"}
                </span>
                <div>
                  <p className="font-semibold">{a.name}</p>
                  <p className="text-xs text-muted">{a.description}</p>
                  {got && <p className="mt-0.5 text-xs text-gold">Débloqué {timeAgo(got.unlockedAt)}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel>
        <SectionTitle>Duo Legacy</SectionTitle>
        {duo.legacy.length === 0 ? (
          <p className="text-sm text-muted">Votre chronologie se remplira au fil de vos parties.</p>
        ) : (
          <ol className="relative ml-2 border-l border-line">
            {duo.legacy.map((l) => (
              <li key={l.id} className="mb-4 ml-4">
                <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-tide" aria-hidden />
                <p className="text-sm font-semibold">{l.title}</p>
                {l.detail && <p className="text-sm text-muted">{l.detail}</p>}
                <p className="text-xs text-faint">{timeAgo(l.createdAt)}</p>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <DuoSettings name={duo.name} />
    </div>
  );
}

function DuoSettings({ name: initial }: { name: string }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [name, setName] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api("/api/duo", { method: "PATCH", body: { name } });
      await mutate("/api/duo");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function leave() {
    try {
      await api("/api/duo/leave", { method: "POST" });
      await Promise.all([mutate("/api/duo"), mutate("/api/me")]);
      router.push("/");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Panel>
      <SectionTitle>Réglages du duo</SectionTitle>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label="Nom du duo" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </div>
        <Button onClick={save} loading={saving} variant="secondary">
          Enregistrer
        </Button>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <ButtonLink href="/me" variant="secondary">
          Mon profil et ma confidentialité
        </ButtonLink>
        <Button variant="danger" onClick={() => setLeaving(true)}>
          Quitter le duo
        </Button>
      </div>
      {error && (
        <div className="mt-3">
          <ErrorBox message={error} />
        </div>
      )}
      <Modal open={leaving} onClose={() => setLeaving(false)} title="Quitter le duo ?">
        <div className="space-y-2 text-sm text-muted">
          <p>Le duo sera dissous pour vous deux. Les parties en cours seront annulées et ton ou ta partenaire sera prévenu·e.</p>
          <p>L'île, les étincelles et l'historique restent attachés au duo dissous et ne sont plus modifiables. Vos profils, niveaux individuels et comptes ne changent pas.</p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setLeaving(false)}>
            Rester
          </Button>
          <Button variant="danger" onClick={leave}>
            Dissoudre le duo
          </Button>
        </div>
      </Modal>
    </Panel>
  );
}
