"use client";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { api } from "@/lib/api";
import { useDuo } from "@/lib/hooks";
import { Avatar, Button, ButtonLink, ErrorBox, Loading, Panel } from "@/components/ui";

export default function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { data: duo } = useDuo();
  const { data, error, isLoading } = useSWR<any>(`/api/duo/invitations/${code}`);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (isLoading) return <Loading />;
  if (error) return <ErrorBox message={error.message} />;
  if (duo?.duo)
    return (
      <Panel className="mx-auto max-w-md">
        <p className="font-semibold">Tu fais déjà partie d'un duo.</p>
        <p className="mt-1 text-sm text-muted">Pour en former un nouveau, quitte d'abord ton duo actuel depuis Notre duo › Réglages.</p>
        <ButtonLink href="/" className="mt-4">
          Retour à l'accueil
        </ButtonLink>
      </Panel>
    );

  async function accept() {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/duo/invitations/${code}/accept`, { method: "POST" });
      await Promise.all([mutate("/api/duo"), mutate("/api/me")]);
      router.replace("/onboarding?step=identity");
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md pt-6">
      <Panel className="flex flex-col items-center gap-4 text-center">
        <Avatar avatar={data.inviter.avatar} size={84} />
        <h1 className="font-display text-xl font-bold">{data.inviter.displayName} t'invite à former un duo</h1>
        {data.valid ? (
          <>
            <p className="text-sm text-muted">
              En acceptant, vous partagerez un espace commun : une île, des étincelles, un historique de parties et une discussion privée. Chacun garde son profil et peut quitter le duo à tout moment.
            </p>
            {err && <ErrorBox message={err} />}
            <Button size="lg" variant="duo" onClick={accept} loading={busy} className="w-full">
              Accepter et former notre duo
            </Button>
            <ButtonLink href="/" variant="ghost">
              Plus tard
            </ButtonLink>
          </>
        ) : (
          <p className="text-sm text-muted">Cette invitation n'est plus valide ({data.status === "EXPIRED" ? "expirée" : "déjà utilisée ou annulée"}). Demande un nouveau code.</p>
        )}
      </Panel>
    </div>
  );
}
