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
  { href: "/", key: "nav.home", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { href: "/play", key: "nav.play", icon: "M6 11h4M8 9v4M15 12h.01M18 10h.01M7 6h10a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z" },
  { href: "/world", key: "nav.world", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" },
  { href: "/compete", key: "nav.compete", icon: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" },
  { href: "/duo", key: "nav.duo", icon: "M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM15 20h6v-1a5 5 0 0 0-6-4.9M2 20v-1a6 6 0 0 1 12 0v1zM17 11a3 3 0 1 0 0-6" },
] as const;

export function Icon({ d, size = 22 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function active(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inGame = pathname.startsWith("/play/session/");
  const bare = pathname.startsWith("/onboarding");
  if (bare) return <main className="mx-auto min-h-dvh max-w-2xl px-4 py-6">{children}</main>;

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="hidden h-dvh overflow-y-auto flex-col gap-1 bg-panel px-4 py-6 lg:flex">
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
                "press flex items-center gap-3 rounded-2xl px-3 py-3 text-[15px] font-bold transition-colors",
                active(pathname, n.href) ? "bg-ink text-white" : "text-muted hover:bg-abyss hover:text-ink",
              )}
            >
              <Icon d={n.icon} />
              {t(n.key)}
            </Link>
          ))}
        </nav>
        <div className="mt-auto">
          <PartnerCard />
          <p className="mt-3 px-2 text-xs text-faint">Édité par MIET</p>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:h-dvh">
        <TopBar compact={inGame} />
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <main className="mx-auto w-full max-w-5xl px-4 pt-4 pb-8 sm:px-6 lg:pb-10">{children}</main>
        </div>
      </div>

      {!inGame && (
        <nav aria-label="Navigation principale" className="no-select shrink-0 bg-panel px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
          <ul className="grid grid-cols-5">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active(pathname, n.href) ? "page" : undefined}
                  className={clsx("press mx-auto flex w-full max-w-[5.5rem] flex-col items-center gap-1 whitespace-nowrap rounded-2xl py-2 text-[11px] leading-none font-bold", active(pathname, n.href) ? "bg-ink text-white" : "text-muted")}
                >
                  <Icon d={n.icon} />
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
    <header className="z-20 flex shrink-0 items-center justify-between gap-3 bg-abyss px-4 py-2.5 sm:px-6">
      <Link href="/" className="min-w-0 lg:invisible">
        <Logo small />
      </Link>
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={clsx("flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", connected ? "text-ok" : "bg-gold/10 text-gold")}
          role="status"
          aria-live="polite"
        >
          <span className={clsx("h-2 w-2 rounded-full", connected ? "bg-ok" : "animate-pulse bg-gold")} />
          {connected ? <span className={compact ? "sr-only" : "sr-only sm:not-sr-only"}>{t("conn.online")}</span> : t("conn.offline")}
        </span>
        <Link href="/chat" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-panel text-ink" aria-label="Discussion du duo">
          <Icon d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" size={20} />
        </Link>
        <Notifications />
        <Link href="/me" aria-label="Mon profil" className="shrink-0 rounded-full">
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
        className="press relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-panel text-ink"
      >
        <Icon d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4" size={20} />
        {unread > 0 && <span className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-bold text-ink">{unread}</span>}
      </button>
      {open && (
        <div className="pop absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-panel ring-1 ring-ink/10">
          <p className="px-4 pt-4 pb-2 text-base font-extrabold">Notifications</p>
          <ul className="max-h-[60vh] overflow-y-auto">
            {!data?.notifications.length && <li className="px-4 py-6 text-sm text-muted">Rien de nouveau pour l'instant.</li>}
            {data?.notifications.map((n) => (
              <li key={n.id}>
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
    <Link href="/duo" className="press flex items-center gap-3 rounded-2xl bg-abyss p-3">
      <Avatar avatar={partner?.avatar} size={36} online={partner?.online} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{partner?.displayName}</p>
        <p className="text-xs text-muted">{partner?.online === null ? t("presence.hidden") : partner?.online ? t("presence.online") : t("presence.offline")}</p>
      </div>
    </Link>
  );
}
