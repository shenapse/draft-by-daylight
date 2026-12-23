// /guide/organizer — for the people who set the rules and run the event: worked examples first, then
// the reasons, a lookup for house rules, and the day itself in order. The text is in guide/content.ts.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router';
import { BUILT_IN_TEMPLATES, RULE_EXAMPLES, planSimpleDraft, type RuleExampleId } from '@pb/core';
import { GuideSwitch } from '../components/GuideLink';
import { Button, buttonClass, cx, IconCheck, IconClose, IconDown, Notice, StatusIcon } from '../components/ui';
import { SequenceStrip } from '../editor/SequenceStrip';
import type { EditorState } from '../editor/model';
import { CHAPTERS, guidePath, type ChapterId, type PartId } from '../guide/anchors';
import { BASE_POOL, builderPlan, loadBuilder, storeBuilder, templateStateFrom, type BuilderState } from '../guide/builderState';
import { ORGANIZER_CONTENT, type OrganizerContent } from '../guide/content';
import { DraftFlow } from '../guide/DraftFlow';
import { Rich } from '../guide/Rich';
import { TeamBuilder, useEstimate } from '../guide/TeamBuilder';
import { useI18n } from '../i18n';
import { roster } from '../lib/roster';
import { PageShell } from './PageShell';
import { forkPath, openFromGuide } from './templates';

const DUEL = BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-1v1')!.template.ruleset;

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
    const folded = el.querySelector<HTMLDetailsElement>(':scope > details');
    if (folded) folded.open = true;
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

function useActiveChapter(): ChapterId {
  const [active, setActive] = useState<ChapterId>('example');
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id as ChapterId);
      },
      // The chapter that crosses a line a little below the top.
      { rootMargin: '-20% 0px -79% 0px' },
    );
    for (const c of CHAPTERS) {
      const el = document.getElementById(c.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return active;
}

export function OrganizerGuidePage() {
  const { t, lang } = useI18n();
  const c = ORGANIZER_CONTENT[lang];
  const navigate = useNavigate();
  const active = useActiveChapter();
  const [builder, setBuilder] = useState<BuilderState>(loadBuilder);
  useAnchorScroll();

  useEffect(() => storeBuilder(builder), [builder]);

  useEffect(() => {
    const prev = document.title;
    document.title = `${c.pageTitle} — ${t('app.name')}`;
    return () => {
      document.title = prev;
    };
  }, [c, t]);

  const open = (state: EditorState) => openFromGuide(navigate, state);

  return (
    <PageShell wide>
      <GuideSwitch current="organizer" />
      <div className="lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-8">
        <Toc c={c} active={active} />
        <article className="min-w-0 space-y-12">
          <header>
            <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">{c.title}</h1>
            <p className="mt-2 max-w-3xl text-sm text-muted sm:text-base">{c.lead}</p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {c.goals.map((g) => (
                <li key={g.to}>
                  <Link to={guidePath(g.to)} className="block h-full rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong hover:bg-surface-2">
                    <span className="block text-sm font-bold">{g.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">{g.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </header>

          <Chapter id="example" c={c}>
            <Duel c={c} />
            <Part id="example-team" c={c}>
              <P text={c.builder.lead} />
              <TeamBuilder c={c} state={builder} onChange={setBuilder} onOpen={open} />
            </Part>
          </Chapter>
          <Design c={c} onTry={(p) => setBuilder({ ...p, chosen: [...BASE_POOL] })} />
          <Recipes c={c} onOpen={open} />
          <Check c={c} />
          <Run c={c} />

          <Chapter id="sides" c={c}>
            <Fold title={c.sides.summary}>
              <Bullets items={c.sides.points} />
            </Fold>
          </Chapter>

          <Chapter id="faq" c={c}>
            <div className="divide-y divide-border rounded-lg border border-border bg-surface">
              {c.faq.map((f) => (
                <Fold key={f.q} title={f.q} bare testId="organizer-faq-item">
                  <P text={f.a} />
                  {f.to && (
                    <Link to={guidePath(f.to)} className="mt-1.5 inline-block text-sm text-muted underline hover:text-fg">
                      {c.more}
                      <span className="sr-only"> ({c.parts[f.to as PartId]})</span>
                    </Link>
                  )}
                </Fold>
              ))}
            </div>
          </Chapter>
        </article>
      </div>
    </PageShell>
  );
}

// ----------------------------------------------------------------------------- layout

function Toc({ c, active }: { c: OrganizerContent; active: ChapterId }) {
  const [open, setOpen] = useState(false);
  const list = (all: boolean) => (
    <ol className="space-y-0.5 text-sm">
      {CHAPTERS.map((ch, i) => {
        const on = ch.id === active;
        return (
          <li key={ch.id}>
            <Link
              to={guidePath(ch.id)}
              onClick={() => setOpen(false)}
              aria-current={on ? 'true' : undefined}
              className={cx('flex gap-2 rounded-md px-2 py-1.5', on ? 'bg-surface-3 font-semibold text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg')}
            >
              <span className="tabular-nums">{i + 1}</span>
              {c.chapters[ch.id].title}
            </Link>
            {(all || on) && ch.parts.length > 0 && (
              <ul className="my-0.5 ml-4 border-l border-border pl-2">
                {ch.parts.map((p) => (
                  <li key={p}>
                    <Link to={guidePath(p)} onClick={() => setOpen(false)} className="block rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-fg">
                      {c.parts[p]}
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
      <nav aria-label={c.toc} className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] self-start overflow-y-auto lg:block" data-testid="toc-desktop">
        <p className="mb-2 px-2 text-xs font-semibold text-muted">{c.toc}</p>
        {list(false)}
      </nav>
      <nav aria-label={c.toc} className="sticky top-0 z-20 -mx-3 mb-6 border-b border-border bg-bg sm:-mx-4 lg:hidden" data-testid="toc-mobile">
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm sm:px-4 [&::-webkit-details-marker]:hidden">
            <span className="font-semibold">{c.toc}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted">{c.chapters[active].title}</span>
            <IconDown className="size-4 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="max-h-[70dvh] overflow-y-auto border-t border-border px-1 py-2 sm:px-2">{list(true)}</div>
        </details>
      </nav>
    </>
  );
}

const SCROLL = 'scroll-mt-16 lg:scroll-mt-4';

function Chapter({ id, c, children }: { id: ChapterId; c: OrganizerContent; children: ReactNode }) {
  const n = CHAPTERS.findIndex((x) => x.id === id) + 1;
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cx(SCROLL, 'space-y-4')}>
      <header className="border-b border-border pb-3">
        <h2 id={`${id}-h`} tabIndex={-1} className="flex items-baseline gap-3 text-xl font-bold !outline-none sm:text-2xl">
          <span className="text-accent-hover tabular-nums">{n}</span>
          {c.chapters[id].title}
        </h2>
        <p className="mt-1 text-sm text-muted">{c.chapters[id].lead}</p>
      </header>
      {/* `details` is found as a direct child of the section when a link leads here. */}
      {children}
    </section>
  );
}

function Part({ id, c, children, aside }: { id: PartId; c: OrganizerContent; children: ReactNode; aside?: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cx(SCROLL, 'space-y-3 rounded-lg border border-border bg-surface p-3 sm:p-5')}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`${id}-h`} tabIndex={-1} className="text-base font-bold !outline-none sm:text-lg">
          {c.parts[id]}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Fold({ title, children, bare, testId }: { title: ReactNode; children: ReactNode; bare?: boolean; testId?: string }) {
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

function P({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cx('text-sm leading-relaxed text-muted', className)}>
      <Rich text={text} />
    </p>
  );
}

function Bullets({ items, ordered }: { items: readonly string[]; ordered?: boolean }) {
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

/** A table that becomes a list of cards on phones. The first column names the row. */
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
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

// ----------------------------------------------------------------------------- chapters

function Duel({ c }: { c: OrganizerContent }) {
  const plan = useMemo(() => planSimpleDraft({ pool: DUEL.pool, bansPerTeam: 3, setCount: DUEL.setCount }, roster), []);
  const d = c.duel;
  return (
    <Part id="example-1v1" c={c}>
      <P text={d.lead} />
      <DraftFlow plan={plan} c={c} killers={DUEL.pool} />
      <Bullets items={d.reads} />
      <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
        <div>
          <h4 className="mb-2 text-sm font-semibold">{d.settingsTitle}</h4>
          <Bullets items={d.settings} />
        </div>
        <div>
          <h4 className="mb-2 text-sm font-semibold">{d.customizeTitle}</h4>
          <Bullets ordered items={d.customize} />
        </div>
      </div>
      <Link to={forkPath('builtin-1v1')} className={buttonClass('primary', 'lg', 'max-sm:w-full')} data-testid="guide-duel-fork">
        {d.open}
      </Link>
    </Part>
  );
}

function Design({ c, onTry }: { c: OrganizerContent; onTry: (s: Omit<BuilderState, 'chosen'>) => void }) {
  const navigate = useNavigate();
  const estimate = useEstimate(c);
  const d = c.design;
  const h = d.presetHead;
  return (
    <Chapter id="design" c={c}>
      <Part id="design-presets" c={c}>
        <P text={d.presetLead} />
        <Table
          head={[h.use, h.setup, h.actions, h.why, '']}
          rows={d.presets.map((p) => {
            const s = { setCount: p.sets, size: p.pool, bansPerTeam: p.bans };
            const { actions } = builderPlan({ ...s, chosen: [...BASE_POOL] });
            return [
              p.use,
              <span className="font-medium text-fg sm:whitespace-nowrap">{d.presetSetup(p.sets, p.pool, p.bans)}</span>,
              `${c.builder.actionsValue(actions)}${c === ORGANIZER_CONTENT.ja ? '・' : ', '}${estimate(actions)}`,
              p.why,
              <Button
                size="sm"
                aria-label={`${d.tryIt}: ${p.use}`}
                onClick={() => {
                  onTry(s);
                  navigate(guidePath('example-team'));
                }}
              >
                {d.tryIt}
              </Button>,
            ];
          })}
        />
        <p className="text-xs text-faint">{c.builder.timeNote}</p>
      </Part>
      {d.topics.map((x) => (
        <Part key={x.id} id={x.id} c={c}>
          <div className={cx('grid gap-2', x.options.length === 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2')}>
            {x.options.map((o) => (
              <div key={o.name} className="rounded-md border border-border bg-bg/40 px-3 py-2.5">
                <h4 className="text-sm font-semibold">{o.name}</h4>
                <dl className="mt-1.5 space-y-1 text-sm text-muted">
                  {(['good', 'bad'] as const).map((k) => (
                    <div key={k} className="flex items-start gap-1.5">
                      <dt className={cx('mt-0.5 shrink-0', k === 'good' ? 'text-pick-text' : 'text-ban')}>
                        {k === 'good' ? <IconCheck className="size-4" /> : <IconClose className="size-4" />}
                        <span className="sr-only">{d[k]}</span>
                      </dt>
                      <dd>{o[k]}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <div className="rounded-md border border-accent/50 bg-accent/10 px-3 py-2.5 text-sm">
            <p>
              <span className="mr-2 text-xs font-semibold text-muted">{d.recommended}</span>
              <Rich text={x.pick} />
            </p>
            <P text={x.why} className="mt-1" />
          </div>
        </Part>
      ))}
    </Chapter>
  );
}

function Recipes({ c, onOpen }: { c: OrganizerContent; onOpen: (s: EditorState) => void }) {
  const { t } = useI18n();
  const r = c.recipes;
  return (
    <Chapter id="recipes" c={c}>
      <div className="grid gap-2 sm:grid-cols-2">
        {[r.choose.simple, r.choose.custom].map((x) => (
          <div key={x} className="rounded-lg border border-border bg-surface px-4 py-3">
            <P text={x} />
          </div>
        ))}
      </div>
      <ul className="space-y-2">
        {RULE_EXAMPLES.map((e) => {
          const x = r.examples[e.id as RuleExampleId];
          return (
            <li key={e.id} data-testid={`recipe-${e.id}`}>
              <Fold
                title={
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {x.want}
                    <span className="rounded bg-surface-3 px-1.5 py-0.5 text-xs font-medium text-muted">{t(`editor.seq.${e.seq}`)}</span>
                  </span>
                }
              >
                <SequenceStrip ruleset={e.ruleset} className="mb-3 rounded-md border border-border bg-bg/40 p-3" />
                <Bullets ordered items={x.how} />
                {x.watch && (
                  <Notice className="mt-3">
                    <Rich text={x.watch} />
                  </Notice>
                )}
                <Button className="mt-3 max-sm:w-full" onClick={() => onOpen(templateStateFrom(e.ruleset, x.want))}>
                  {r.open}
                </Button>
                <p className="mt-1.5 text-xs text-faint">{r.openHint}</p>
              </Fold>
            </li>
          );
        })}
      </ul>
      <Part id="recipes-parts" c={c}>
        <P text={r.partsLead} />
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {r.partsList.map((p) => (
            <div key={p.name}>
              <dt className="text-sm font-semibold">
                <Rich text={p.name} />
              </dt>
              <dd>
                <P text={p.body} />
              </dd>
            </div>
          ))}
        </dl>
      </Part>
      <Part id="recipes-limits" c={c}>
        <P text={r.limitsLead} />
        <dl className="divide-y divide-border">
          {r.limits.map((l) => (
            <div key={l.rule} className="py-2.5">
              <dt className="flex items-start gap-2 text-sm font-semibold">
                <IconClose className="mt-0.5 size-4 shrink-0 text-ban" />
                {l.rule}
              </dt>
              <dd className="pl-6">
                <P text={l.instead} />
              </dd>
            </div>
          ))}
        </dl>
      </Part>
    </Chapter>
  );
}

function Check({ c }: { c: OrganizerContent }) {
  const { t } = useI18n();
  const k = c.check;
  return (
    <Chapter id="check" c={c}>
      <Part id="check-preview" c={c}>
        <Bullets ordered items={k.previewList} />
        <Notice>
          <Rich text={k.rehearsal} />
        </Notice>
      </Part>
      <Part id="check-errors" c={c}>
        <P text={k.errorsLead} />
        <dl className="divide-y divide-border">
          {k.errors.map((e) => (
            <div key={e.what} className="py-2.5">
              <dt className="flex items-start gap-2 text-sm font-semibold">
                {e.level !== 'none' && <StatusIcon tone={e.level === 'error' ? 'error' : 'warn'} className="mt-0.5" />}
                <span>
                  {e.level !== 'none' && <span className="sr-only">{t(e.level === 'error' ? 'editor.issues.error' : 'editor.issues.warning')}: </span>}
                  {e.what}
                </span>
              </dt>
              <dd className="pl-6">
                <P text={e.fix} />
              </dd>
            </div>
          ))}
        </dl>
      </Part>
      <Part id="check-save" c={c}>
        <Table
          head={[k.saveHead.unit, k.saveHead.holds, k.saveHead.use]}
          rows={k.units.map((u) => [<Rich text={u.unit} />, <Rich text={u.holds} />, <Rich text={u.use} />])}
        />
        <P text={k.placesLead} />
        <dl className="space-y-2.5">
          {k.places.map((p) => (
            <div key={p.name}>
              <dt className="text-sm font-semibold">
                <Rich text={p.name} />
              </dt>
              <dd>
                <P text={p.body} />
              </dd>
            </div>
          ))}
        </dl>
        <Notice tone="warn">
          <Rich text={k.copyRule} />
        </Notice>
      </Part>
    </Chapter>
  );
}

function Run({ c }: { c: OrganizerContent }) {
  const { t } = useI18n();
  const r = c.run;
  return (
    <Chapter id="run" c={c}>
      <ol className="space-y-3 border-l-2 border-accent/50 pl-3 sm:pl-5">
        {r.steps.map((s) => (
          <li key={s.id} className="relative">
            <span aria-hidden className="absolute top-5 -left-[18px] size-2.5 rounded-full bg-accent sm:-left-[26px]" />
            <Part id={s.id} c={c} aside={<span className="rounded bg-surface-3 px-1.5 py-0.5 text-xs font-medium text-muted">{s.when}</span>}>
              <Bullets items={s.points} />
              {s.note && (
                <Notice tone="warn">
                  <Rich text={s.note} />
                </Notice>
              )}
              {s.id === 'run-staff' && (
                <Table
                  head={[r.powersHead.action, t('editor.room.staffed'), t('editor.room.selfService')]}
                  rows={r.powers.map((p) => [p.action, p.staffed, p.self])}
                />
              )}
            </Part>
          </li>
        ))}
      </ol>
    </Chapter>
  );
}
