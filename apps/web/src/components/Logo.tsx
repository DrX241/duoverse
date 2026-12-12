export function Logo({ small }: { small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={small ? 26 : 30} height={small ? 26 : 30} viewBox="0 0 64 64" aria-hidden>
        <circle cx="25" cy="32" r="13" fill="#8b6cff" />
        <circle cx="39" cy="32" r="13" fill="#ff7a5c" fillOpacity=".85" />
        <path d="M32 21.2a13 13 0 0 1 0 21.6 13 13 0 0 1 0-21.6z" fill="#4cc2ff" />
      </svg>
      <span className={small ? "font-display text-sm font-bold tracking-wide" : "font-display text-base font-bold tracking-wide"}>DUOVERSE</span>
    </span>
  );
}
