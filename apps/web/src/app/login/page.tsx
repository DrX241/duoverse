"use client";
import Link from "next/link";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { api } from "@/lib/api";
import { Button, ErrorBox, Field } from "@/components/ui";
import { Logo } from "@/components/Logo";

export default function Login() {
  const { mutate } = useSWRConfig();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setLoading(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: { email: f.get("email"), password: f.get("password") } });
      await mutate("/api/me");
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <Link href="/welcome" className="mb-10">
        <Logo />
      </Link>
      <h1 className="font-display text-2xl font-bold">Content de te revoir</h1>
      <p className="mt-1 text-muted">Ton duo t'attend peut-être.</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
        <Field label="Adresse e-mail" name="email" type="email" autoComplete="email" required />
        <Field label="Mot de passe" name="password" type="password" autoComplete="current-password" required />
        {error && <ErrorBox message={error} />}
        <Button type="submit" size="lg" loading={loading}>
          Se connecter
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted">
        Pas encore de compte ?{" "}
        <Link href={"/register" + (typeof window !== "undefined" ? window.location.search : "")} className="font-semibold text-tide">
          Créer un compte
        </Link>
      </p>
    </main>
  );
}
