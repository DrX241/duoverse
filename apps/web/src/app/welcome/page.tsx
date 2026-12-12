import Link from "next/link";
import { Logo } from "@/components/Logo";

const UNIVERSES = [
  { name: "Paradox", color: "#8b6cff", text: "Vous voyez le même monde différemment. L'un explore à l'aveugle, l'autre voit toute la carte." },
  { name: "Love Wars", color: "#3fa7ff", text: "Ordres secrets, feintes et revanches. La rivalité reste dans le jeu." },
  { name: "Duo Arena", color: "#ff7a5c", text: "Des duels de deux minutes, pour une pause ou pour départager la soirée." },
  { name: "Secret Life", color: "#f5b942", text: "Des enquêtes qui avancent sur plusieurs jours, chacun à son rythme." },
];

export default function Welcome() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 pb-12">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <Link href="/login" className="rounded-full px-4 py-2 text-sm font-semibold text-muted hover:text-ink">
          Se connecter
        </Link>
      </header>

      <section className="grid flex-1 items-center gap-10 py-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="font-display text-4xl leading-[1.05] font-bold sm:text-6xl">
            Two players.
            <br />
            Infinite possibilities.
          </h1>
          <p className="mt-5 max-w-[46ch] text-lg text-muted">
            DUOVERSE est une plateforme de jeux pensée pour deux. Même canapé ou deux villes différentes : vous jouez dans la même partie, chacun sur son appareil.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className="inline-flex h-14 items-center rounded-full bg-ion px-7 font-semibold text-white">
              Créer mon compte
            </Link>
            <Link href="/login" className="inline-flex h-14 items-center rounded-full border border-line px-7 font-semibold">
              J'ai déjà un compte
            </Link>
          </div>
        </div>

        <div className="relative mx-auto aspect-square w-full max-w-sm" aria-hidden>
          <div className="orb-a absolute top-[18%] left-[4%] h-[62%] w-[62%] rounded-full bg-[radial-gradient(circle_at_35%_30%,#b9a8ff,#8b6cff_55%,#4a2fd0)] opacity-90 mix-blend-screen" />
          <div className="orb-b absolute top-[18%] right-[4%] h-[62%] w-[62%] rounded-full bg-[radial-gradient(circle_at_65%_30%,#ffc2b2,#ff7a5c_55%,#c8402a)] opacity-85 mix-blend-screen" />
          <p className="absolute inset-x-0 bottom-0 text-center text-sm text-muted">Chacun sa couleur. Ensemble, une troisième.</p>
        </div>
      </section>

      <section aria-label="Les univers" className="grid gap-3 sm:grid-cols-2">
        {UNIVERSES.map((u) => (
          <article key={u.name} className="rounded-2xl border border-line bg-panel/70 p-5" style={{ borderLeftColor: u.color, borderLeftWidth: 4 }}>
            <h2 className="font-display text-lg font-semibold">{u.name}</h2>
            <p className="mt-1 text-sm text-muted">{u.text}</p>
          </article>
        ))}
      </section>
      <p className="mt-8 text-xs text-faint">
        Les scores de DUOVERSE mesurent des parties, pas votre relation. Jouez pour le plaisir, la complicité et la revanche.
      </p>
      <p className="mt-3 text-xs text-faint">Un jeu édité par MIET.</p>
    </main>
  );
}
