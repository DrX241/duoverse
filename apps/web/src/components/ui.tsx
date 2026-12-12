"use client";
import clsx from "clsx";
import Link from "next/link";
import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import type { AvatarDTO } from "@/lib/hooks";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "duo";

const variants: Record<Variant, string> = {
  primary: "bg-ion text-white hover:bg-[#9a7fff] shadow-[0_6px_24px_-8px_rgb(139_108_255/.8)]",
  duo: "text-white bg-[linear-gradient(100deg,var(--color-ion),var(--color-tide)_50%,var(--color-ember))] shadow-[0_8px_30px_-10px_rgb(76_194_255/.7)]",
  secondary: "bg-panel-2 text-ink border border-line hover:border-muted",
  ghost: "text-muted hover:text-ink hover:bg-panel-2",
  danger: "bg-danger/15 text-danger border border-danger/40 hover:bg-danger/25",
};

export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "h-8 px-3 text-sm",
        size === "md" && "h-11 px-5 text-[15px]",
        size === "lg" && "h-14 px-7 text-base",
        variants[variant],
        className,
      )}
    >
      {loading && <Spinner small />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = "primary", className, children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={clsx("inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-colors", variants[variant], className)}>
      {children}
    </Link>
  );
}

export function Panel({ className, children, as: As = "section" }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" }) {
  return <As className={clsx("rounded-[var(--radius-panel)] border border-line bg-panel/80 p-4 sm:p-5", className)}>{children}</As>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="font-display text-lg font-semibold">{children}</h2>
      {action}
    </div>
  );
}

export function Chip({ children, tone = "default", className }: { children: ReactNode; tone?: "default" | "ion" | "ember" | "tide" | "gold" | "ok" | "danger"; className?: string }) {
  const tones = {
    default: "bg-panel-2 text-muted border-line",
    ion: "bg-ion/15 text-[#b9a8ff] border-ion/40",
    ember: "bg-ember/15 text-[#ffab97] border-ember/40",
    tide: "bg-tide/15 text-[#9edcff] border-tide/40",
    gold: "bg-gold/15 text-gold border-gold/40",
    ok: "bg-ok/15 text-ok border-ok/40",
    danger: "bg-danger/15 text-danger border-danger/40",
  };
  return <span className={clsx("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium", tones[tone], className)}>{children}</span>;
}

export function Avatar({ avatar, size = 40, ring, online }: { avatar?: Partial<AvatarDTO> | null; size?: number; ring?: string; online?: boolean | null }) {
  const shape = avatar?.frame === "squircle" ? "rounded-[30%]" : avatar?.frame === "hex" ? "[clip-path:polygon(25%_5%,75%_5%,100%_50%,75%_95%,25%_95%,0_50%)]" : "rounded-full";
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span
        className={clsx("grid h-full w-full place-items-center", shape)}
        style={{
          background: `radial-gradient(circle at 30% 25%, ${avatar?.accent ?? "#ff7a5c"}, ${avatar?.color ?? "#8b6cff"} 70%)`,
          boxShadow: ring ? `0 0 0 2px var(--color-abyss), 0 0 0 4px ${ring}` : undefined,
          fontSize: size * 0.5,
        }}
        aria-hidden
      >
        {avatar?.glyph ?? "✦"}
      </span>
      {online !== undefined && online !== null && (
        <span
          className={clsx("absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-abyss", online ? "bg-ok" : "bg-faint")}
          title={online ? "En ligne" : "Hors ligne"}
        />
      )}
    </span>
  );
}

export function Progress({ value, max, color = "var(--color-tide)", label }: { value: number; max: number; color?: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label} className="h-2 w-full overflow-hidden rounded-full bg-abyss-2">
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span className={clsx("inline-block animate-spin rounded-full border-2 border-current border-t-transparent", small ? "h-4 w-4" : "h-6 w-6")} aria-label="Chargement" />;
}

export function Loading({ label = "Chargement…" }: { label?: string }) {
  return (
    <div className="flex min-h-[30vh] items-center justify-center gap-3 text-muted" role="status">
      <Spinner /> {label}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-[#ffb3c0]">
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Réessayer
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ glyph, title, children, action }: { glyph: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-line px-5 py-6">
      <span className="text-3xl" aria-hidden>
        {glyph}
      </span>
      <p className="font-semibold">{title}</p>
      {children && <p className="max-w-prose text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, error, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <input
        {...rest}
        className={clsx(
          "h-12 rounded-xl border bg-abyss-2 px-4 text-base text-ink outline-none placeholder:text-faint focus:border-tide",
          error ? "border-danger" : "border-line",
          rest.className,
        )}
      />
      {error ? <span className="text-danger">{error}</span> : hint ? <span className="text-faint">{hint}</span> : null}
    </label>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-3xl border border-line bg-panel p-0 text-ink backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        <button onClick={onClose} className="rounded-full px-2 text-xl text-muted hover:text-ink" aria-label="Fermer">
          ×
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

/** Marks features that are designed but not built yet. Never shown as working. */
export function NotYet({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-faint px-2 py-0.5 text-xs text-faint" title="Fonctionnalité prévue, pas encore disponible">
      Bientôt : {children}
    </span>
  );
}
