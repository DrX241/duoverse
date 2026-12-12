"use client";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { AvatarEditor } from "@/components/AvatarEditor";
import { Button, ErrorBox, Field, Loading, Modal, Panel, Progress, SectionTitle } from "@/components/ui";

export default function MePage() {
  const { data, mutate } = useMe();
  const { mutate: globalMutate } = useSWRConfig();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  if (!data) return <Loading />;
  const u = data.user;

  async function patch(path: string, body: unknown, label: string) {
    setError(null);
    try {
      await api(path, { method: "PATCH", body });
      await mutate();
      setSaved(label);
      setTimeout(() => setSaved(null), 2000);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    await globalMutate(() => true, undefined, { revalidate: false });
    window.location.href = "/welcome";
  }

  async function deleteAccount() {
    setError(null);
    try {
      await api("/api/me", { method: "DELETE", body: { password } });
      window.location.href = "/welcome";
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const toggles: { key: string; label: string; hint: string }[] = [
    { key: "notifyInvites", label: "Invitations à jouer", hint: "Quand ton duo ouvre un salon." },
    { key: "notifyTurn", label: "C'est ton tour", hint: "Dans les parties asynchrones." },
    { key: "notifyWorld", label: "Nouveautés sur votre île", hint: "Constructions et projets communs." },
    { key: "notifyPartnerOnline", label: "Ton duo est disponible", hint: "Désactivé par défaut." },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Mon profil</h1>
        <p className="text-sm text-muted">{u.email}</p>
      </div>
      {saved && (
        <p role="status" className="rounded-xl bg-ok/10 px-4 py-2 text-sm text-ok">
          {saved} enregistré.
        </p>
      )}
      {error && <ErrorBox message={error} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <SectionTitle>Avatar</SectionTitle>
          <AvatarEditor initial={u.avatar} onSaved={() => setSaved("Avatar")} />
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel>
            <SectionTitle>Progression individuelle</SectionTitle>
            <p className="mb-2 font-display font-semibold">Niveau {u.level.level}</p>
            <Progress value={u.level.into} max={u.level.needed} color="var(--color-ion)" label="Progression individuelle" />
            <p className="mt-1 text-xs text-muted">
              {u.level.into} / {u.level.needed} XP
            </p>
          </Panel>
          <Panel>
            <SectionTitle>Profil</SectionTitle>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void patch("/api/me/profile", { displayName: f.get("displayName"), bio: f.get("bio") }, "Profil");
              }}
            >
              <Field label="Pseudo" name="displayName" defaultValue={u.displayName} minLength={2} maxLength={32} />
              <Field label="Bio" name="bio" defaultValue={u.bio} maxLength={280} />
              <Button type="submit" variant="secondary">
                Enregistrer le profil
              </Button>
            </form>
          </Panel>
        </div>
      </div>

      <Panel>
        <SectionTitle>Notifications</SectionTitle>
        <ul className="flex flex-col gap-3">
          {toggles.map((t) => (
            <li key={t.key}>
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <span>
                  <span className="block font-medium">{t.label}</span>
                  <span className="text-sm text-muted">{t.hint}</span>
                </span>
                <input type="checkbox" className="h-5 w-5 accent-[var(--color-tide)]" checked={!!u.preferences?.[t.key]} onChange={(e) => patch("/api/me/preferences", { [t.key]: e.target.checked }, "Préférence")} />
              </label>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-faint">Les notifications push sur téléphone et les heures calmes arriveront avec la phase 2. DUOVERSE n'envoie jamais de rappel culpabilisant.</p>
      </Panel>

      <Panel>
        <SectionTitle>Confidentialité</SectionTitle>
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block font-medium">Afficher ma présence en ligne</span>
            <span className="text-sm text-muted">Si désactivé, ton duo ne voit pas quand tu es connecté·e.</span>
          </span>
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-tide)]" checked={u.privacy.showPresence} onChange={(e) => patch("/api/me/privacy", { showPresence: e.target.checked }, "Confidentialité")} />
        </label>
        <p className="mt-4 text-sm text-muted">Aucune donnée personnelle, aucun message et aucune photo n'est transmis à un fournisseur d'IA. Les fonctionnalités d'IA futures demanderont ton accord explicite.</p>
      </Panel>

      <Panel>
        <SectionTitle>Compte</SectionTitle>
        <div className="flex flex-wrap gap-2">
          <a href="/api/me/export" className="inline-flex h-11 items-center rounded-full border border-line bg-panel-2 px-5 font-semibold">
            Télécharger mes données
          </a>
          <Button variant="secondary" onClick={logout}>
            Se déconnecter
          </Button>
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Supprimer mon compte
          </Button>
        </div>
      </Panel>

      <Modal open={deleting} onClose={() => setDeleting(false)} title="Supprimer ton compte ?">
        <div className="space-y-2 text-sm text-muted">
          <p>Cette action est définitive. Ton duo sera dissous et ton ou ta partenaire prévenu·e.</p>
          <p>Tes messages restent visibles par ton ex-partenaire mais ne sont plus associés à ton nom. Si plus aucun membre n'a de compte, l'île et l'historique du duo sont supprimés.</p>
        </div>
        <div className="mt-4">
          <Field label="Confirme avec ton mot de passe" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(false)}>
            Annuler
          </Button>
          <Button variant="danger" disabled={!password} onClick={deleteAccount}>
            Supprimer définitivement
          </Button>
        </div>
      </Modal>
      <p className="text-center text-xs text-faint">DUOVERSE est un jeu édité par MIET.</p>
    </div>
  );
}
