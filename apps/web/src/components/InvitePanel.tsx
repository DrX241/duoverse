"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/lib/api";
import { useDuo } from "@/lib/hooks";
import { Button, ErrorBox, Field, Panel } from "./ui";

/** Pairing: share my code / link / QR, or enter my partner's code. */
export function InvitePanel() {
  const router = useRouter();
  const { data, mutate } = useDuo();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [entered, setEntered] = useState("");

  useEffect(() => {
    if (data?.pendingInvitation) setCode(data.pendingInvitation.code);
  }, [data?.pendingInvitation]);

  const link = code && typeof window !== "undefined" ? `${window.location.origin}/join/${code}` : "";

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ code: string }>("/api/duo/invitations", { method: "POST" });
      setCode(r.code);
      await mutate();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!link) return;
    if (navigator.share) {
      await navigator.share({ title: "DUOVERSE", text: "Rejoins-moi sur DUOVERSE pour former notre duo !", url: link }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel>
        <h3 className="font-semibold">Inviter mon ou ma partenaire</h3>
        <p className="mt-1 text-sm text-muted">Partage ton code. Votre duo sera créé dès que l'invitation sera acceptée.</p>
        {code ? (
          <div className="mt-4 flex flex-col items-start gap-4">
            <p data-testid="invite-code" className="font-display text-3xl font-bold tracking-[0.2em] text-tide" aria-label={`Code ${code.split("").join(" ")}`}>
              {code}
            </p>
            <div className="rounded-xl bg-white p-2">
              <QRCodeSVG value={link} size={132} aria-label="QR code de l'invitation" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={share}>
                {copied ? "Lien copié" : "Partager le lien"}
              </Button>
              <Button size="sm" variant="ghost" onClick={create} loading={busy}>
                Nouveau code
              </Button>
            </div>
            <p className="text-xs text-faint">Valable 7 jours. Cette page se met à jour toute seule quand ton duo accepte.</p>
          </div>
        ) : (
          <Button className="mt-4" onClick={create} loading={busy}>
            Générer mon code
          </Button>
        )}
      </Panel>
      <Panel>
        <h3 className="font-semibold">J'ai reçu un code</h3>
        <p className="mt-1 text-sm text-muted">Saisis le code de ton ou ta partenaire pour voir son invitation.</p>
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (entered.trim()) router.push(`/join/${entered.trim().toUpperCase()}`);
          }}
        >
          <Field label="Code d'invitation" value={entered} onChange={(e) => setEntered(e.target.value.toUpperCase())} maxLength={8} placeholder="ex. K7PQ2MXA" autoCapitalize="characters" />
          <Button type="submit" variant="secondary">
            Voir l'invitation
          </Button>
        </form>
      </Panel>
      {error && (
        <div className="md:col-span-2">
          <ErrorBox message={error} />
        </div>
      )}
    </div>
  );
}
