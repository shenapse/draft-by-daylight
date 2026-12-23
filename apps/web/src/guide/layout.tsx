// The frame and the building blocks of the two long guides: contents at the side (a bar on phones),
// numbered chapters, and parts that can each be linked to.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router';
import { GuideNext, GuideSwitch } from '../components/GuideLink';
import { cx, IconDown } from '../components/ui';
import { useI18n } from '../i18n';
import { PageShell } from '../pages/PageShell';
import { guideOf, guidePath, type ChapterId, type GuideAnchor, type GuideId, type PartId } from './anchors';
import { GUIDE_COMMON } from './common';
import { Rich } from './Rich';

type Chapters = readonly { id: ChapterId; parts: readonly PartId[] }[];

export interface GuideHead {
  pageTitle: string;
  title: string;
  lead: string;
  goals: { to: GuideAnchor; title: string; body: string }[];
}

/** Goes to the place in the address, also when it is already the current one. */
function useAnchorScroll() {
  const { hash, key } = useLocation();
  const nav = useNavigationType();
  useEffect(() => {
    const el = hash ? document.getElementById(hash.slice(1)) : null;
    if (!el) {
      // Going back returns to where the reader was.
      if (nav !== 'POP') window.scrollTo({ top: 0 });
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
  }, [hash, key, nav]);
}

function useActiveChapter(chapters: Chapters): ChapterId {
  const [active, setActive] = useState<ChapterId>(chapters[0]!.id);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id as ChapterId);
      },
      // The chapter that crosses a line a little below the top.
      { rootMargin: '-20% 0px -79% 0px' },
    );
    for (const c of chapters) {
      const el = document.getElementById(c.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [chapters]);
  return active;
}

const ChaptersContext = createContext<Chapters>([]);

export function GuideLayout({ guide, head, chapters, children }: { guide: GuideId; head: GuideHead; chapters: Chapters; children: ReactNode }) {
  const { t } = useI18n();
  const active = useActiveChapter(chapters);
  useAnchorScroll();

  useEffect(() => {
    const prev = document.title;
    document.title = `${head.pageTitle} — ${t('app.name')}`;
    return () => {
      document.title = prev;
    };
  }, [head, t]);

  return (
    <ChaptersContext.Provider value={chapters}>
      <PageShell wide>
        <GuideSwitch current={guide} />
        <div className="lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-8">
          <Toc chapters={chapters} active={active} />
          <article className="min-w-0 space-y-12">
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
            {children}
            <GuideNext current={guide} />
          </article>
        </div>
      </PageShell>
    </ChaptersContext.Provider>
  );
}

function Toc({ chapters, active }: { chapters: Chapters; active: ChapterId }) {
  const { lang } = useI18n();
  const { toc, titles } = GUIDE_COMMON[lang];
  const [open, setOpen] = useState(false);
  const list = (all: boolean) => (
    <ol className="space-y-0.5 text-sm">
      {chapters.map((ch, i) => {
        const on = ch.id === active;
        return (
          <li key={ch.id}>
            <Link
              to={guidePath(ch.id)}
              onClick={() => setOpen(false)}
              aria-current={on ? 'true' : undefined}
              className={cx('flex gap-2 rounded-md px-2 py-1.5', on ? 'bg-surface-3 font-semibold text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg')}
            >
              <span className="min-w-4 text-right tabular-nums">{i + 1}</span>
              {titles[ch.id]}
            </Link>
            {(all || on) && ch.parts.length > 0 && (
              <ul className="my-0.5 ml-4 border-l border-border pl-2">
                {ch.parts.map((p) => (
                  <li key={p}>
                    <Link
                      to={guidePath(p)}
                      onClick={() => setOpen(false)}
                      className="block rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-fg max-lg:py-1.5"
                    >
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
  );
  return (
    <>
      <nav aria-label={toc} className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] self-start overflow-y-auto lg:block" data-testid="toc-desktop">
        <p className="mb-2 px-2 text-xs font-semibold text-muted">{toc}</p>
        {list(false)}
      </nav>
      <nav aria-label={toc} className="sticky top-0 z-20 -mx-3 mb-6 border-b border-border bg-bg sm:-mx-4 lg:hidden" data-testid="toc-mobile">
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm sm:px-4 [&::-webkit-details-marker]:hidden">
            <span className="font-semibold">{toc}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted">{titles[active]}</span>
            <IconDown className="size-4 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="max-h-[70dvh] overflow-y-auto border-t border-border px-1 py-2 sm:px-2">{list(true)}</div>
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
