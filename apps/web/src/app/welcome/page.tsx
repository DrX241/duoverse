import Link from "next/link";
import { listManifests } from "@duoverse/engine";
import { Logo } from "@/components/Logo";
import { COVERS, modesText } from "@/games/meta";

export default function Welcome() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-4 pb-10">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <Link href="/login" className="press rounded-full bg-panel px-4 py-2.5 text-sm font-bold">
          Se connecter
        </Link>
      </header>

      <section className="rounded-[2rem] bg-panel px-6 pt-8 pb-6">
        <div className="relative mx-auto h-44 w-64" aria-hidden>
          <div className="absolute top-0 left-0 h-44 w-44 rounded-full bg-ion" />
          <div className="absolute top-8 right-0 h-36 w-36 rounded-[2.25rem] bg-ember mix-blend-multiply" />
        </div>
        <h1 className="font-display mt-8 text-[2rem] leading-[1.05]">Des jeux à deux, chacun sur son téléphone</h1>
        <p className="mt-3 text-[17px] leading-relaxed text-muted">
          Vous jouez dans la même partie, sur le même canapé ou à 500 km. Certains jeux se font ensemble, d'autres l'un contre l'autre.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Link href="/register" className="press flex h-14 items-center justify-center rounded-full bg-ink text-[17px] font-bold text-white">
            Créer mon compte
          </Link>
          <Link href="/login" className="press flex h-14 items-center justify-center rounded-full bg-abyss-2 text-[17px] font-bold">
            J'ai déjà un compte
          </Link>
        </div>
      </section>

      <section aria-label="Les jeux" className="mt-4 flex flex-col gap-3">
        {listManifests().map((g) => {
          const c = COVERS[g.id];
          return (
            <article key={g.id} className="flex items-center justify-between gap-3 rounded-[1.75rem] px-5 py-5" style={{ background: c?.bg, color: c?.fg }}>
              <div className="min-w-0">
                <h2 className="font-display text-xl leading-tight">{g.name}</h2>
                <p className="mt-1 text-sm opacity-90">
                  {modesText(g.modes)}, {g.durationMinutes[0]} à {g.durationMinutes[1]} min
                </p>
              </div>
              <svg width="52" height="52" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
                <path d={c?.icon} />
              </svg>
            </article>
          );
        })}
      </section>
      <p className="mt-8 text-center text-xs text-faint">Un jeu édité par MIET.</p>
    </main>
  );
}
