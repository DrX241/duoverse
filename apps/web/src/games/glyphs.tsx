/** Flat game pieces drawn in SVG (no emoji): they scale with the font size, like text. */
type P = { className?: string };

export function CrystalGlyph({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" className={className} aria-hidden>
      <path d="M12 2 21 12 12 22 3 12z" fill="var(--color-ion)" />
      <path d="M12 7 16 12 12 17 8 12z" fill="#fff" fillOpacity=".55" />
    </svg>
  );
}

export function SentinelGlyph({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10" fill="var(--color-danger)" />
      <circle cx="12" cy="12" r="4" fill="#fff" />
    </svg>
  );
}

export function ExitGlyph({ className, open = true }: P & { open?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" className={className} aria-hidden>
      <rect x="3" y="2" width="18" height="20" rx="5" fill={open ? "var(--color-ok)" : "#9aa0b4"} />
      <rect x="10" y="7" width="4" height="10" rx="2" fill="#fff" />
    </svg>
  );
}
