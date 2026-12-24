// The frame and the building blocks of the two long guides: an overview, a page for each numbered
// chapter, parts that can each be linked to, and the contents with a search at the side (a bar on phones).
import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigationType, useParams } from 'react-router';
import { GuideNext, GuideSwitch } from '../components/GuideLink';
import { cx, IconDown, IconSearch } from '../components/ui';
import { useI18n } from '../i18n';
import { PageShell } from '../pages/PageShell';
import { GUIDE_PATHS, guideOf, guidePath, oldAddress, type ChapterId, type GuideAnchor, type GuideId, type PartId } from './anchors';
import { GUIDE_COMMON } from './common';
import { Rich } from './Rich';
import type { GuideTexts } from './search';
import { SearchBox, SearchResults, useGuideSearch } from './SearchBox';

type Chapters = readonly { id: ChapterId; parts: readonly PartId[] }[];

export interface GuideHead {
  pageTitle: string;
  title: string;
  lead: string;
  goals: { to: GuideAnchor; title: string; body: string }[];
}

/** Goes to the place in the address, also when it is already the current one. */
function useAnchorScroll(chapter: ChapterId | null) {
  const { hash, key } = useLocation();
  const nav = useNavigationType();
  useEffect(() => {
    const el = hash ? document.getElementById(hash.slice(1)) : null;
    if (!el) {
      // Going back returns to where the reader was.
      if (nav === 'POP') return;
      window.scrollTo({ top: 0 });
      if (chapter) document.getElementById(`${chapter}-h`)?.focus({ preventScroll: true });
      return;
    }
    const go = () => el.scrollIntoView({ block: 'start' });
    go();
    el.querySelector<HTMLElement>('h2, h3')?.focus({ preventScroll: true });
    // The fonts arrive after the first paint and change the height of everything above: stay at the
    // place until the reader does something.
    const settle = new ResizeObserver(go);
    settle.observe(document.body);
    const signs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const stop = () => {
      settle.disconnect();
      window.clearTimeout(timer);
      for (const s of signs) window.removeEventListener(s, stop);
    };
    const timer = window.setTimeout(stop, 5000);
    for (const s of signs) window.addEventListener(s, stop, { passive: true });
    return stop;
  }, [chapter, hash, key, nav]);
}

/** Finds the chapter in the address (null: the overview). Old addresses go on to where their place is now. */
export function GuideRoute<C extends ChapterId>({ guide, chapters, children }: { guide: GuideId; chapters: readonly { id: C }[]; children: (chapter: C | null) => ReactNode }) {
  const { chapter } = useParams();
  const { hash } = useLocation();
  if (chapter === undefined) {
    const now = oldAddress(guide, hash);
    return now ? <Navigate to={now} replace /> : children(null);
  }
  const known = chapters.find((c) => c.id === chapter);
  return known ? children(known.id) : <Navigate to={GUIDE_PATHS[guide]} replace />;
}

const ChaptersContext = createContext<Chapters>([]);

interface LayoutProps {
  guide: GuideId;
  head: GuideHead;
  chapters: Chapters;
  leads: Partial<Record<ChapterId, string>>;
  /** What the search looks through. */
  texts: GuideTexts;
  /** The chapter shown, or null for the overview. */
  current: ChapterId | null;
  /** The chapter itself. */
  children: ReactNode;
}

export function GuideLayout({ guide, head, chapters, leads, texts, current, children }: LayoutProps) {
  const { t, lang } = useI18n();
  const chapterTitle = current && GUIDE_COMMON[lang].titles[current];
  useAnchorScroll(current);

  useEffect(() => {
    const prev = document.title;
    document.title = [chapterTitle, head.pageTitle, t('app.name')].filter(Boolean).join(' — ');
    return () => {
      document.title = prev;
    };
  }, [chapterTitle, head, t]);

  return (
    <ChaptersContext.Provider value={chapters}>
      <PageShell wide>
        <GuideSwitch current={guide} />
        <div className="lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-8">
          <Toc guide={guide} chapters={chapters} current={current} texts={texts} />
          <article className="min-w-0 space-y-8">
            {current ? (
              <>
                <h1 className="!mb-3 text-sm font-semibold text-muted">
                  <Link to={GUIDE_PATHS[guide]} className="hover:text-fg hover:underline">
                    {head.title}
                  </Link>
                </h1>
                {/* A chapter starts afresh: nothing of the one before stays in its place. */}
                <Fragment key={current}>{children}</Fragment>
                <ChapterNav guide={guide} chapters={chapters} current={current} />
              </>
            ) : (
              <>
                <header>
                  <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">{head.title}</h1>
                  <p className="mt-2 max-w-3xl text-sm text-muted sm:text-base">{head.lead}</p>
                  <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                    {head.goals.map((g) => (
                      <li key={g.to}>
                        <CardLink to={g.to} title={g.title} body={g.body} />
                      </li>
                    ))}
                  </ul>
                </header>
                <ChapterIndex chapters={chapters} leads={leads} />
              </>
            )}
            <GuideNext current={guide} />
          </article>
        </div>
      </PageShell>
    </ChaptersContext.Provider>
  );
}

/** Every chapter with its lead and parts, on the overview. */
function ChapterIndex({ chapters, leads }: { chapters: Chapters; leads: LayoutProps['leads'] }) {
  const { lang } = useI18n();
  const c = GUIDE_COMMON[lang];
  return (
    <section aria-labelledby="chapters-h">
      <h2 id="chapters-h" className="mb-3 text-lg font-bold">
        {c.chapters}
      </h2>
      <ol className="grid gap-2 md:grid-cols-2" data-testid="chapter-index">
        {chapters.map((ch, i) => (
          <li key={ch.id} className="rounded-lg border border-border bg-surface px-4 py-3">
            <h3 className="font-bold">
              <Link to={guidePath(ch.id)} className="flex items-baseline gap-2 hover:underline">
                <span className="text-accent-hover tabular-nums">{i + 1}</span>
                {c.titles[ch.id]}
              </Link>
            </h3>
            <P text={leads[ch.id] ?? ''} className="mt-1 !text-xs" />
            {ch.parts.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {ch.parts.map((p) => (
                  <li key={p}>
                    <Link to={guidePath(p)} className="block rounded bg-surface-3 px-2 py-1 text-muted hover:text-fg">
                      {c.titles[p]}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function ChapterNav({ guide, chapters, current }: { guide: GuideId; chapters: Chapters; current: ChapterId }) {
  const { lang } = useI18n();
  const c = GUIDE_COMMON[lang];
  const at = chapters.findIndex((x) => x.id === current);
  const step = (i: number, label: string, rel: 'prev' | 'next') => {
    const ch = chapters[i];
    return (
      ch && (
        <Link
          to={guidePath(ch.id)}
          rel={rel}
          data-testid={`chapter-${rel}`}
          className={cx(
            'flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong hover:bg-surface-2',
            rel === 'next' && 'flex-row-reverse text-right sm:col-start-2',
          )}
        >
          <IconDown className={cx('size-4 text-muted', rel === 'prev' ? 'rotate-90' : '-rotate-90')} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted">{label}</span>
            <span className="block text-sm font-bold">
              {i + 1}. {c.titles[ch.id]}
            </span>
          </span>
        </Link>
      )
    );
  };
  return (
    <nav aria-label={c.chapterNav} data-testid="chapter-nav">
      <div className="grid gap-2 sm:grid-cols-2">
        {step(at - 1, c.prev, 'prev')}
        {step(at + 1, c.next, 'next')}
      </div>
      <p className="mt-3 text-center text-sm">
        <Link to={GUIDE_PATHS[guide]} className="text-muted underline hover:text-fg" data-testid="chapter-overview">
          {c.overview}
        </Link>
      </p>
    </nav>
  );
}

/** The contents and the search: at the side, or behind a bar on phones. What is searched for replaces the contents. */
function Toc({ guide, chapters, current, texts }: Pick<LayoutProps, 'guide' | 'chapters' | 'current' | 'texts'>) {
  const { lang } = useI18n();
  const { toc, tocAndSearch, overview, titles } = GUIDE_COMMON[lang];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const results = useGuideSearch(chapters, texts, query);
  const leave = () => {
    setOpen(false);
    setQuery('');
  };
  const list = (all: boolean) => (
    <>
      <Link
        to={GUIDE_PATHS[guide]}
        onClick={leave}
        aria-current={current ? undefined : 'page'}
        className={cx('mb-0.5 block rounded-md px-2 py-1.5 text-sm', current ? 'text-muted hover:bg-surface-2 hover:text-fg' : 'bg-surface-3 font-semibold text-fg')}
      >
        {overview}
      </Link>
      <ol className="space-y-0.5 text-sm">
        {chapters.map((ch, i) => {
          const on = ch.id === current;
          return (
            <li key={ch.id}>
              <Link
                to={guidePath(ch.id)}
                onClick={leave}
                aria-current={on ? 'page' : undefined}
                className={cx('flex gap-2 rounded-md px-2 py-1.5', on ? 'bg-surface-3 font-semibold text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg')}
              >
                <span className="min-w-4 text-right tabular-nums">{i + 1}</span>
                {titles[ch.id]}
              </Link>
              {(all || on) && ch.parts.length > 0 && (
                <ul className="my-0.5 ml-4 border-l border-border pl-2">
                  {ch.parts.map((p) => (
                    <li key={p}>
                      <Link to={guidePath(p)} onClick={leave} className="block rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-fg max-lg:py-1.5">
                        {titles[p]}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
  const body = (all: boolean) => (results ? <SearchResults results={results} query={query} onOpen={leave} /> : list(all));
  return (
    <>
      <nav aria-label={toc} className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] flex-col self-start lg:flex" data-testid="toc-desktop">
        <SearchBox query={query} onChange={setQuery} count={results?.length} />
        <div className="mt-2 min-h-0 overflow-y-auto">{body(false)}</div>
      </nav>
      <nav aria-label={tocAndSearch} className="sticky top-0 z-20 -mx-3 mb-6 border-b border-border bg-bg sm:-mx-4 lg:hidden" data-testid="toc-mobile">
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm sm:px-4 [&::-webkit-details-marker]:hidden">
            <IconSearch className="size-4 text-muted" />
            <span className="shrink-0 font-semibold">{tocAndSearch}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted">{current ? titles[current] : overview}</span>
            <IconDown className="size-4 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex max-h-[70dvh] flex-col border-t border-border px-1 py-2 sm:px-2">
            <SearchBox query={query} onChange={setQuery} count={results?.length} />
            <div className="mt-2 min-h-0 overflow-y-auto">{body(true)}</div>
          </div>
        </details>
      </nav>
    </>
  );
}

const SCROLL = 'scroll-mt-16 lg:scroll-mt-4';

export function Chapter({ id, lead, children }: { id: ChapterId; lead: string; children: ReactNode }) {
  const { lang } = useI18n();
  const n = useContext(ChaptersContext).findIndex((x) => x.id === id) + 1;
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cx(SCROLL, 'space-y-4')}>
      <header className="border-b border-border pb-3">
        <h2 id={`${id}-h`} tabIndex={-1} className="flex items-baseline gap-3 text-xl font-bold !outline-none sm:text-2xl">
          <span className="text-accent-hover tabular-nums">{n}</span>
          {GUIDE_COMMON[lang].titles[id]}
        </h2>
        <p className="mt-1 text-sm text-muted">
          <Rich text={lead} />
        </p>
      </header>
      {children}
    </section>
  );
}

export function Part({ id, children, aside, see }: { id: PartId; children: ReactNode; aside?: ReactNode; see?: readonly GuideAnchor[] | undefined }) {
  const { lang } = useI18n();
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cx(SCROLL, 'space-y-3 rounded-lg border border-border bg-surface p-3 sm:p-5')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 id={`${id}-h`} tabIndex={-1} className="text-base font-bold !outline-none sm:text-lg">
          {GUIDE_COMMON[lang].titles[id]}
        </h3>
        {aside}
      </div>
      {children}
      {see && <See to={see} from={guideOf(id)} />}
    </section>
  );
}

/** Links to other places. One in the other guide says so. */
export function See({ to, from }: { to: readonly GuideAnchor[]; from: GuideId }) {
  const { lang } = useI18n();
  const c = GUIDE_COMMON[lang];
  return (
    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border pt-3 text-sm">
      <span className="text-xs font-semibold text-faint">{c.see}</span>
      {to.map((a) => {
        const g = guideOf(a);
        return (
          <Link key={a} to={guidePath(a)} className="text-muted underline hover:text-fg">
            {g !== from && g !== 'player' && `${c.inGuide[g]}${lang === 'ja' ? '：' : ': '}`}
            {c.titles[a]}
          </Link>
        );
      })}
    </p>
  );
}

export function CardLink({ to, title, body }: { to: GuideAnchor; title: string; body: string }) {
  return (
    <Link to={guidePath(to)} className="block h-full rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong hover:bg-surface-2">
      <span className="block text-sm font-bold">{title}</span>
      <span className="mt-0.5 block text-xs text-muted">{body}</span>
    </Link>
  );
}

export function Fold({ title, children, bare, testId }: { title: ReactNode; children: ReactNode; bare?: boolean; testId?: string }) {
  return (
    <details className={cx('group', !bare && 'rounded-lg border border-border bg-surface')} data-testid={testId}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{title}</span>
        <IconDown className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}

export function P({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cx('text-sm leading-relaxed text-muted', className)}>
      <Rich text={text} />
    </p>
  );
}

export function Bullets({ items, ordered }: { items: readonly string[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List className={cx('space-y-1.5 pl-5 text-sm leading-relaxed text-muted marker:text-faint', ordered ? 'list-decimal' : 'list-disc')}>
      {items.map((x) => (
        <li key={x}>
          <Rich text={x} />
        </li>
      ))}
    </List>
  );
}

/** A name and what it means, row by row. */
export function Terms({ items }: { items: readonly { name: string; body: string }[] }) {
  return (
    <dl className="divide-y divide-border rounded-md border border-border bg-bg/40">
      {items.map((x) => (
        <div key={x.name} className="gap-x-4 px-3 py-2 sm:grid sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <dt className="text-sm font-semibold">
            <Rich text={x.name} />
          </dt>
          <dd>
            <P text={x.body} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A table that becomes a list of cards on phones. The first column names the row. */
export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="w-full text-left text-sm max-sm:block">
      <thead className="max-sm:sr-only">
        <tr className="border-b border-border text-xs text-muted">
          {head.map((h, i) => (
            <th key={i} scope="col" className="px-2 py-2 font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="max-sm:block">
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-border align-top last:border-0 max-sm:block max-sm:py-2">
            {r.map((cell, k) =>
              k === 0 ? (
                <th key={k} scope="row" className="px-2 py-2 font-semibold max-sm:block max-sm:py-1">
                  {cell}
                </th>
              ) : (
                <td key={k} className="px-2 py-2 text-muted max-sm:block max-sm:py-0.5">
                  {head[k] && <span className="mr-2 text-xs text-faint sm:hidden">{head[k]}</span>}
                  {cell}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
