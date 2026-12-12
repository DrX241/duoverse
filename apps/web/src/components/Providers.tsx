"use client";
import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SWRConfig } from "swr";
import { fetcher, ApiError } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { SocketProvider } from "@/lib/socket";
import { setLocale } from "@/lib/i18n";
import { AppShell } from "./AppShell";
import { Loading, ErrorBox } from "./ui";

const PUBLIC = ["/welcome", "/login", "/register"];

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return (
    <SWRConfig value={{ fetcher, revalidateOnFocus: true, errorRetryCount: 2 }}>
      <Gate>{children}</Gate>
    </SWRConfig>
  );
}

function Gate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data, error, isLoading, mutate } = useMe();
  const isPublic = PUBLIC.includes(pathname);
  const unauth = error instanceof ApiError && error.status === 401;

  useEffect(() => {
    if (unauth && !isPublic) router.replace(pathname === "/" ? "/welcome" : `/login?next=${encodeURIComponent(pathname)}`);
    if (data && isPublic) router.replace(safeNext(new URLSearchParams(window.location.search).get("next")) ?? (pathname === "/register" ? "/onboarding" : "/"));
  }, [unauth, isPublic, data, pathname, router]);

  useEffect(() => {
    if (data?.user.preferences?.locale) setLocale(data.user.preferences.locale);
  }, [data]);

  if (isPublic) return unauth || error ? <>{children}</> : <Loading />;
  if (isLoading || unauth) return <Loading />;
  if (error)
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorBox message={error.message ?? "Impossible de charger ton compte."} onRetry={() => mutate()} />
      </div>
    );
  if (!data) return <Loading />;
  return (
    <SocketProvider enabled>
      <AppShell>{children}</AppShell>
    </SocketProvider>
  );
}

/** Only allow same-site relative redirects (no open redirect). */
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}
