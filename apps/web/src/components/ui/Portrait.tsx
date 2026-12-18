// Killer portrait or map image with a neutral placeholder when the roster has no image yet.
import { useState } from 'react';

/** Two-letter monogram from an English name ("The Nurse" → "NU", "The Dark Lord" → "DL"). */
function monogram(name: string): string {
  const words = name.replace(/^The\s+/i, '').split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}

export function Portrait({
  src,
  name,
  className = 'size-14',
  dimmed,
}: {
  src: string | null | undefined;
  /** English name, used for the placeholder monogram. The visible label is rendered by the caller. */
  name: string;
  className?: string;
  dimmed?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const show = src && !failed;
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-3 ${className} ${dimmed ? 'opacity-40 grayscale' : ''}`}
    >
      {show ? (
        <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span className="text-sm font-semibold tracking-wide text-muted">{monogram(name)}</span>
      )}
    </span>
  );
}
