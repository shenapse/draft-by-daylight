// The search of a guide: its field and what was found. The searching itself is in search.ts.
import { useMemo, useRef } from 'react';
import { Link } from 'react-router';
import { IconButton, IconClose, IconSearch } from '../components/ui';
import { useI18n } from '../i18n';
import { guidePath, type ChapterId, type GuideAnchor, type PartId } from './anchors';
import { GUIDE_COMMON } from './common';
import { plainText } from './marks';
import { highlight, search, termsOf, type Entry, type GuideTexts, type Result } from './search';

/** The places found, or null while nothing is searched for. */
export function useGuideSearch(chapters: readonly { id: ChapterId; parts: readonly PartId[] }[], texts: GuideTexts, query: string): Result[] | null {
  const { lang, t } = useI18n();
  const terms = termsOf(query);
  const searching = terms.length > 0;
  // Prepared at the first letter: most readers never search.
  const entries = useMemo(() => {
    if (!searching) return [];
    const { titles } = GUIDE_COMMON[lang];
    const entry = (id: GuideAnchor, chapter: string | null): Entry => ({ id, title: titles[id], chapter, lines: (texts[id] ?? []).map((x) => plainText(x, lang, t)) });
    return chapters.flatMap((ch, i) => [entry(ch.id, null), ...ch.parts.map((p) => entry(p, `${i + 1}. ${titles[ch.id]}`))]);
  }, [searching, chapters, texts, lang, t]);
  return searching ? search(entries, terms) : null;
}

export function SearchBox({ query, onChange, count }: { query: string; onChange: (q: string) => void; count: number | undefined }) {
  const { lang } = useI18n();
  const c = GUIDE_COMMON[lang].search;
  const input = useRef<HTMLInputElement>(null);
  return (
    <div role="search" className="p-0.5">
      <div className="relative">
        <IconSearch className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted" />
        <input
          ref={input}
          type="search"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // While Japanese is being typed, Escape belongs to the input method.
            if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
            e.preventDefault();
            onChange('');
          }}
          aria-label={c.label}
          placeholder={c.label}
          autoComplete="off"
          className="h-9 w-full rounded-md border border-border-strong bg-bg pr-9 pl-8 text-sm text-fg placeholder:text-faint focus:border-focus focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          data-testid="guide-search"
        />
        {query && (
          <IconButton
            label={c.clear}
            className="absolute top-1 right-1"
            onClick={() => {
              onChange('');
              input.current?.focus();
            }}
          >
            <IconClose />
          </IconButton>
        )}
      </div>
      <p role="status" className={count === undefined ? 'sr-only' : 'mt-1.5 px-2 text-xs text-muted'}>
        {count !== undefined && (count ? c.results(count) : c.none)}
      </p>
    </div>
  );
}

export function SearchResults({ results, query, onOpen }: { results: Result[]; query: string; onOpen: () => void }) {
  const terms = termsOf(query);
  return (
    <ul className="space-y-0.5" data-testid="guide-results">
      {results.map((r) => (
        <li key={r.id}>
          <Link to={guidePath(r.id)} onClick={onOpen} className="block rounded-md px-2 py-1.5 hover:bg-surface-2">
            {r.chapter && <span className="block text-xs text-faint">{r.chapter}</span>}
            <span className="block text-sm font-semibold">
              <Highlight text={r.title} terms={terms} />
            </span>
            <span className="mt-0.5 block text-xs break-words text-muted">
              <Highlight text={r.snippet} terms={terms} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  return highlight(text, terms).map((x, i) =>
    x.hit ? (
      <mark key={i} className="rounded-sm bg-accent/40 text-fg">
        {x.text}
      </mark>
    ) : (
      x.text
    ),
  );
}
