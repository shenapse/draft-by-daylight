/** The maps a killer can be played on, each written out in full. Boxed one by one: a wrapped name never reads as two maps. */
export function MapOptions({ maps, className = '' }: { maps: readonly string[]; className?: string }) {
  if (!maps.length) return null;
  return (
    <span className={`flex w-full flex-col gap-0.5 leading-tight text-fg ${className}`} data-testid="pool-maps">
      {maps.map((name, i) => (
        <span key={i} className="rounded-sm bg-surface-3 px-1 py-0.5 text-center text-balance wrap-anywhere">
          {name}
        </span>
      ))}
    </span>
  );
}

/** A banned or picked map in a draft timeline, with its whole name. */
export function MapStepCard({ name, banned, className = '' }: { name: string; banned: boolean; className?: string }) {
  return (
    <span
      data-testid="timeline-map"
      data-map-step={banned ? 'ban' : 'pick'}
      className={`flex items-center gap-1 rounded-md bg-surface-2 px-1.5 text-left leading-tight font-semibold ${
        banned ? 'border border-ban/60 text-fg/85' : 'border-2 border-pick text-fg'
      } ${className}`}
    >
      <span aria-hidden className={`shrink-0 font-black ${banned ? 'text-ban' : 'text-pick-text'}`}>
        {banned ? '✕' : '✓'}
      </span>
      <span className="min-w-0 text-balance wrap-anywhere">{name}</span>
    </span>
  );
}
