import { useId } from "react";

/** The mark: player A's disc and player B's square, overlapping. */
export function LogoMark({ size = 30 }: { size?: number }) {
  const clip = useId();
  return (
    <svg width={size} height={size} viewBox="8 12 48 40" aria-hidden>
      <defs>
        <clipPath id={clip}>
          <rect x="28" y="22" width="26" height="26" rx="7" />
        </clipPath>
      </defs>
      <circle cx="25" cy="30" r="15" fill="var(--color-ion)" />
      <rect x="28" y="22" width="26" height="26" rx="7" fill="var(--color-ember)" />
      <circle cx="25" cy="30" r="15" fill="var(--color-ink)" clipPath={`url(#${clip})`} />
    </svg>
  );
}

export function Logo({ small }: { small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={small ? 26 : 32} />
      <span className={small ? "font-display text-sm max-[359px]:sr-only" : "font-display text-base"}>DUOVERSE</span>
    </span>
  );
}
