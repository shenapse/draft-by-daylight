// Service mark: two draft tiles, a pick check and a ban cross. Decorative: the name always sits next to it.
// The favicon (public/favicon.svg) uses the same marks without the tiles.
export function LogoMark({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} fill="none" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="12" width="26" height="40" rx="6" fill="#282d38" />
      <path d="M11 33l5 5 8-11" stroke="#4cc38a" />
      <rect x="34" y="12" width="26" height="40" rx="6" fill="#282d38" />
      <path d="M41 26l12 12M53 26L41 38" stroke="#ff6369" />
    </svg>
  );
}
