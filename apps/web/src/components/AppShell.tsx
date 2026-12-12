"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import useSWR from "swr";
import type { NotificationDTO } from "@duoverse/engine";
import { api } from "@/lib/api";
import { useDuo, useMe } from "@/lib/hooks";
import { useSocket } from "@/lib/socket";
import { t } from "@/lib/i18n";
import { timeAgo } from "@/lib/format";
import { Avatar } from "./ui";
import { Logo } from "./Logo";

const NAV = [
  { href: "/", key: "nav.home", icon: "◉" },
  { href: "/play", key: "nav.play", icon: "▶" },
  { href: "/world", key: "nav.world", icon: "⬢" },
  { href: "/compete", key: "nav.compete", icon: "⚑" },
  { href: "/duo", key: "nav.duo", icon: "∞" },
] as const;

function active(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inGame = pathname.startsWith("/play/session/");
  const bare = pathname.startsWith("/onboarding");
  if (bare) return <main className="mx-auto min-h-dvh max-w-2xl px-4 py-6">{children}</main>;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-1 border-r border-line/60 px-4 py-6 lg:flex">
        <Link href="/" className="mb-6 px-2">
          <Logo />
        </Link>
        <nav aria-label="Navigation principale" className="flex flex-col gap-1">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(pathname, n.href) ? "page" : undefined}
              className={clsx(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors",
                active(pathname, n.href) ? "bg-panel-2 text-ink" : "text-muted hover:text-ink",
              )}
            >
              <span className="w-5 text-center" aria-hidden>
                {n.icon}
              </span>
              {t(n.key)}
            </Link>
          ))}
        </nav>
        <div className="mt-auto">
          <PartnerCard />
          <p className="mt-3 px-2 text-xs text-faint">Édité par MIET</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <TopBar compact={inGame} />
        <main className={clsx("mx-auto w-full max-w-5xl flex-1 px-4 pt-4 sm:px-6", inGame ? "pb-6" : "pb-28 lg:pb-10")}>{children}</main>
      </div>

      {!inGame && (
        <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-abyss/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <ul className="grid grid-cols-5">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active(pathname, n.href) ? "page" : undefined}
                  className={clsx("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium", active(pathname, n.href) ? "text-ink" : "text-faint")}
                >
                  <span className={clsx("text-lg leading-none", active(pathname, n.href) && "text-tide")} aria-hidden>
                    {n.icon}
                  </span>
                  {t(n.key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

function TopBar({ compact }: { compact: boolean }) {
  const { connected } = useSocket();
  const { data: me } = useMe();
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line/40 bg-abyss/85 px-4 py-2.5 backdrop-blur sm:px-6">
      <Link href="/" className="lg:invisible">
        <Logo small />
      </Link>
      <div className="flex items-center gap-2">
        <span
          className={clsx("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs", connected ? "text-ok" : "bg-gold/15 text-gold")}
          role="status"
          aria-live="polite"
        >
          <span className={clsx("h-2 w-2 rounded-full", connected ? "bg-ok" : "animate-pulse bg-gold")} />
          {connected ? (compact ? "" : t("conn.online")) : t("conn.offline")}
        </span>
        <Link href="/chat" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-panel-2 hover:text-ink" aria-label="Discussion du duo">
          💬
        </Link>
        <Notifications />
        <Link href="/me" aria-label="Mon profil" className="rounded-full">
          <Avatar avatar={me?.user.avatar} size={34} />
        </Link>
      </div>
    </header>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const { data, mutate } = useSWR<{ notifications: NotificationDTO[]; unread: number }>("/api/notifications");
  const unread = data?.unread ?? 0;
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      await api("/api/notifications/read", { body: {} }).catch(() => undefined);
      void mutate();
    }
  };
  return (
    <div className="relative">
      <button
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} non lues` : "Notifications"}
        className="relative grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-panel-2 hover:text-ink"
      >
        🔔
        {unread > 0 && <span className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="pop absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
          <p className="border-b border-line px-4 py-3 text-sm font-semibold">Notifications</p>
          <ul className="max-h-[60vh] overflow-y-auto">
            {!data?.notifications.length && <li className="px-4 py-6 text-sm text-muted">Rien de nouveau pour l'instant.</li>}
            {data?.notifications.map((n) => (
              <li key={n.id} className="border-b border-line/50 last:border-0">
                <Link href={n.link ?? "/"} onClick={() => setOpen(false)} className="block px-4 py-3 hover:bg-panel-2">
                  <p className="text-sm font-semibold">{n.title}</p>
                  <p className="text-sm text-muted">{n.body}</p>
                  <p className="mt-1 text-xs text-faint">{timeAgo(n.createdAt)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PartnerCard() {
  const { data } = useDuo();
  const { data: me } = useMe();
  const duo = data?.duo;
  if (!duo) return null;
  const partner = duo.members.find((m) => m.userId !== me?.user.id);
  return (
    <Link href="/duo" className="flex items-center gap-3 rounded-2xl border border-line bg-panel/70 p-3 hover:border-muted">
      <Avatar avatar={partner?.avatar} size={36} online={partner?.online} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{partner?.displayName}</p>
        <p className="text-xs text-muted">{partner?.online === null ? t("presence.hidden") : partner?.online ? t("presence.online") : t("presence.offline")}</p>
      </div>
    </Link>
  );
}
