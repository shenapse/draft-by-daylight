// /guide/organizer, /guide/organizer/:chapter — for the people who run an event: finished setups to choose from, advice on rules,
// preparation, the day itself and trouble. What each setting does is in the room guide (/guide/room).
// The text is in guide/organizerContent.ts.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { EVENT_EXAMPLES, RULE_EXAMPLES, eventTemplate, previewRuleset, type EventExample, type RuleExampleId } from '@pb/core';
import { Button, Checkbox, cx, IconCheck, IconClose, Notice } from '../components/ui';
import { SequenceStrip } from '../editor/SequenceStrip';
import { sidesDrafted, type EditorState } from '../editor/model';
import { guidePath, ORGANIZER_CHAPTERS, type OrganizerChapterId } from '../guide/anchors';
import { basePool, builderPlan, newTemplateState, storeBuilder, templateStateFrom } from '../guide/builderState';
import { estimate, GUIDE_COMMON } from '../guide/common';
import { Bullets, Chapter, Fold, GuideLayout, GuideRoute, P, Part, See, Table } from '../guide/layout';
import { ORGANIZER_CONTENT, type EventText, type OrganizerContent } from '../guide/organizerContent';
import { Rich } from '../guide/Rich';
import { organizerTexts } from '../guide/search';
import { useI18n } from '../i18n';
import { openFromGuide } from './templates';

export function OrganizerGuidePage() {
  return (
    <GuideRoute guide="organizer" chapters={ORGANIZER_CHAPTERS}>
      {(chapter) => <Guide current={chapter} />}
    </GuideRoute>
  );
}

function Guide({ current }: { current: OrganizerChapterId | null }) {
  const { lang } = useI18n();
  const c = ORGANIZER_CONTENT[lang];
  const texts = useMemo(() => organizerTexts(c), [c]);
  const navigate = useNavigate();
  const open = (state: EditorState) => openFromGuide(navigate, state);
  const chapter: Record<OrganizerChapterId, () => ReactNode> = {
    plan: () => <Plan c={c} />,
    example: () => <Examples c={c} onOpen={open} />,
    design: () => <Design c={c} />,
    recipes: () => <Recipes c={c} onOpen={open} />,
    prepare: () => <Prepare c={c} />,
    run: () => <Run c={c} />,
    trouble: () => <Trouble c={c} />,
  };

  return (
    <GuideLayout guide="organizer" head={c.head} chapters={ORGANIZER_CHAPTERS} leads={c.leads} texts={texts} current={current}>
      {current && chapter[current]()}
    </GuideLayout>
  );
}

function Plan({ c }: { c: OrganizerContent }) {
  return (
    <Chapter id="plan" lead={c.leads.plan}>
      <Part id="plan-tool">
        <Table head={c.plan.head} rows={c.plan.rows} />
        <Notice>{c.plan.note}</Notice>
      </Part>
      <Part id="plan-order">
        <Bullets ordered items={c.plan.order} />
      </Part>
    </Chapter>
  );
}

// ----------------------------------------------------------------------------- finished setups

const exampleOf = (x: EventText): EventExample => EVENT_EXAMPLES.find((e) => e.id === x.id)!;

/** Bans and picks a team has to make. */
const choicesOf = (e: EventExample): number => previewRuleset(e.ruleset).items.filter((i) => i.kind === 'ban' || i.kind === 'pick').length;

function Examples({ c, onOpen }: { c: OrganizerContent; onOpen: (s: EditorState) => void }) {
  const { t, lang } = useI18n();
  const common = GUIDE_COMMON[lang];
  const x = c.examples;
  return (
    <Chapter id="example" lead={c.leads.example}>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="example-chooser">
        {x.list.map((e) => {
          const { config, ruleset } = exampleOf(e);
          return (
            <li key={e.id}>
              <Link to={guidePath(e.part)} className="flex h-full flex-col rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong hover:bg-surface-2">
                <span className="text-sm font-bold">{common.titles[e.part]}</span>
                <span className="mt-0.5 flex-1 text-xs text-muted">{e.fits}</span>
                <span className="mt-2 flex flex-wrap gap-1 text-xs font-medium text-muted">
                  {[
                    t(config.mode === 'staffed' ? 'editor.room.staffed' : 'editor.room.selfService'),
                    x.labels.sets(ruleset.setCount),
                    x.labels.killers(ruleset.pool.length),
                    estimate(common, choicesOf(exampleOf(e))),
                  ].map((tag) => (
                    <span key={tag} className="rounded bg-surface-3 px-1.5 py-0.5">
                      {tag}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-faint">{x.note}</p>
      {x.list.map((e) => (
        <Example key={e.id} text={e} c={c} onOpen={onOpen} />
      ))}
    </Chapter>
  );
}

function Example({ text: x, c, onOpen }: { text: EventText; c: OrganizerContent; onOpen: (s: EditorState) => void }) {
  const { t, lang } = useI18n();
  const common = GUIDE_COMMON[lang];
  const l = c.examples.labels;
  const e = exampleOf(x);
  const { config, ruleset } = e;
  const choices = choicesOf(e);
  const solo = config.sideNames === 'player';
  // A phase with a time of its own: the bans of the streamed match.
  const own = ruleset.blocks.flatMap((b) => (b.type === 'phase' && b.timerSec != null ? [b.timerSec] : []))[0];
  const sec = ruleset.timer.defaultSec;

  // Read off the setup itself, so the list always says what the button opens.
  const room: [string, string][] = [
    [t('editor.room.mode'), t(config.mode === 'staffed' ? 'editor.room.staffed' : 'editor.room.selfService')],
    [t('editor.room.startMode'), t(config.startMode === 'staff' ? 'editor.room.startStaff' : 'editor.room.startAuto')],
    [t('editor.room.joinMode'), t(config.joinMode === 'open' ? 'editor.room.joinOpen' : 'editor.room.joinPerTeam')],
    [t('editor.room.sideNames'), t(solo ? 'editor.room.sideNames.player' : 'editor.room.sideNames.captain')],
    [t('editor.room.teamSize'), config.maxTeamMembers == null ? t('editor.room.teamSizeOff') : t('editor.review.teamSizeValue', { n: config.maxTeamMembers })],
    [t('editor.room.grace'), t('editor.review.graceValue', { n: config.captainGraceSec })],
  ];
  const rules: [string, string][] = [
    [t('editor.simple.sets'), l.sets(ruleset.setCount)],
    [t('editor.sec.pool'), l.killers(ruleset.pool.length)],
    [l.choices, `${common.actions(choices)}${lang === 'ja' ? '・' : ', '}${estimate(common, choices)}`],
    [t('editor.sec.timer'), sec === null ? l.noLimit : own === undefined ? t('editor.review.timerValue', { n: sec }) : l.phaseTimer(own, sec)],
    [t('editor.pv.sides'), sidesDrafted(ruleset.sides) ? l.sidesOn : l.sidesOff],
  ];

  return (
    <Part id={x.part} see={x.see} aside={<span className="text-xs text-muted">{x.fits}</span>}>
      <P text={x.assumes} className="!text-fg" />
      <div className="grid gap-3 md:grid-cols-2">
        <Facts title={l.room} rows={room} testId={`event-room-${x.id}`} />
        <Facts title={l.rules} rows={rules} testId={`event-rules-${x.id}`} />
      </div>
      <div className="rounded-md border border-border bg-bg/40 p-3">
        <h4 className="text-sm font-semibold">{l.flow}</h4>
        <P text={x.flow} className="mt-1" />
        <SequenceStrip ruleset={ruleset} className="mt-3" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h4 className="mb-1.5 text-sm font-semibold">{l.why}</h4>
          <Bullets items={x.why} />
        </div>
        <div>
          <h4 className="mb-1.5 text-sm font-semibold">{l.watch}</h4>
          <Bullets items={x.watch} />
        </div>
      </div>
      <div>
        <h4 className="text-sm font-semibold">{l.changes}</h4>
        <Table head={l.changeHead} rows={x.changes.map((r) => [r.want, r.how, r.effect])} />
      </div>
      <div className="rounded-lg border border-border bg-surface-2 p-3 sm:p-4">
        <Button
          variant="primary"
          size="lg"
          className="max-sm:w-full max-sm:!px-3 max-sm:!whitespace-normal"
          aria-label={`${l.open}${lang === 'ja' ? '：' : ': '}${common.titles[x.part]}`}
          onClick={() => onOpen(newTemplateState(eventTemplate(e, x.template), x.template, e.simple))}
          data-testid={`event-open-${x.id}`}
        >
          {l.open}
        </Button>
        <p className="mt-2 text-xs text-muted">{l.openHint}</p>
      </div>
    </Part>
  );
}

function Facts({ title, rows, testId }: { title: string; rows: [string, string][]; testId: string }) {
  return (
    <div className="rounded-md border border-border bg-bg/40 px-3 py-2.5" data-testid={testId}>
      <h4 className="mb-1 text-sm font-semibold">{title}</h4>
      <dl className="divide-y divide-border text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 py-1">
            <dt className="shrink-0 text-xs text-muted">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ----------------------------------------------------------------------------- making the rules

function Design({ c }: { c: OrganizerContent }) {
  const { lang } = useI18n();
  const navigate = useNavigate();
  const common = GUIDE_COMMON[lang];
  const d = c.design;
  const h = d.presetHead;
  return (
    <Chapter id="design" lead={c.leads.design}>
      <Part id="design-presets">
        <P text={d.presetLead} />
        <Table
          head={[h.use, h.setup, h.actions, h.why, '']}
          rows={d.presets.map((p) => {
            const s = { kind: p.kind, setCount: p.sets, size: p.pool, bansPerTeam: p.bans, chosen: basePool(p.kind) };
            const { actions } = builderPlan(s);
            return [
              p.use,
              <span className="font-medium text-fg sm:whitespace-nowrap">{d.presetSetup(p.sets, p.pool, p.bans)}</span>,
              `${common.actions(actions)}${lang === 'ja' ? '・' : ', '}${estimate(common, actions)}`,
              p.why,
              <Button
                size="sm"
                aria-label={`${d.tryIt}: ${p.use}`}
                onClick={() => {
                  // The simulator of the room guide opens with what is stored.
                  storeBuilder(s);
                  navigate(guidePath('simple-try'));
                }}
              >
                {d.tryIt}
              </Button>,
            ];
          })}
        />
        <P text={d.presetNote} />
      </Part>
      {d.topics.map((x) => (
        <Part key={x.id} id={x.id} see={x.see}>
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
    <Chapter id="recipes" lead={c.leads.recipes}>
      <Part id="recipes-list" see={['custom', 'simple']}>
        <P text={r.lead} />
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
      </Part>
      <Part id="recipes-limits">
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

// ----------------------------------------------------------------------------- the event itself

function Prepare({ c }: { c: OrganizerContent }) {
  const p = c.prepare;
  return (
    <Chapter id="prepare" lead={c.leads.prepare}>
      <Part id="prepare-rules" see={p.rulesSee}>
        <Bullets items={p.rules} />
      </Part>
      <Part id="prepare-rehearsal" see={p.rehearsalSee}>
        <Bullets ordered items={p.rehearsal} />
        <Notice tone="warn">
          <Rich text={p.rehearsalNote} />
        </Notice>
      </Part>
      <Part id="run-staff" see={p.rolesSee}>
        <Table head={p.rolesHead} rows={p.roles} />
        <Bullets items={p.rolesNotes} />
      </Part>
    </Chapter>
  );
}

const CHECKS_KEY = 'pb.guide.checks';

function loadChecks(): string[] {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(CHECKS_KEY) ?? '[]');
    return Array.isArray(x) ? x.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** The checklist. Ticks are kept in this browser: the page is left and opened again during an event. */
function Run({ c }: { c: OrganizerContent }) {
  const r = c.run;
  const [checked, setChecked] = useState<string[]>(loadChecks);
  useEffect(() => {
    try {
      localStorage.setItem(CHECKS_KEY, JSON.stringify(checked));
    } catch {
      /* storage unavailable */
    }
  }, [checked]);
  const keys = r.steps.flatMap((s) => s.checks.map((_, i) => `${s.id}.${i}`));
  const done = keys.filter((k) => checked.includes(k)).length;

  return (
    <Chapter id="run" lead={c.leads.run}>
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-sm font-medium tabular-nums" data-testid="checklist-progress">
          {r.progress(done, keys.length)}
        </p>
        <Button size="sm" disabled={!done} onClick={() => setChecked([])} data-testid="checklist-clear">
          {r.clear}
        </Button>
      </div>
      <ol className="space-y-3 border-l-2 border-accent/50 pl-3 sm:pl-5">
        {r.steps.map((s) => (
          <li key={s.id} className="relative">
            <span aria-hidden className="absolute top-5 -left-[18px] size-2.5 rounded-full bg-accent sm:-left-[26px]" />
            <Part id={s.id} see={s.see} aside={<When>{s.when}</When>}>
              <ul className="space-y-2">
                {s.checks.map((label, i) => {
                  const k = `${s.id}.${i}`;
                  return (
                    <li key={k}>
                      <Checkbox label={label} checked={checked.includes(k)} onChange={(on) => setChecked((xs) => (on ? [...xs, k] : xs.filter((x) => x !== k)))} />
                    </li>
                  );
                })}
              </ul>
              {s.note && (
                <Notice tone="warn">
                  <Rich text={s.note} />
                </Notice>
              )}
            </Part>
          </li>
        ))}
      </ol>
    </Chapter>
  );
}

const When = ({ children }: { children: ReactNode }) => <span className="rounded bg-surface-3 px-1.5 py-0.5 text-xs font-medium text-muted">{children}</span>;

function Trouble({ c }: { c: OrganizerContent }) {
  const x = c.trouble;
  return (
    <Chapter id="trouble" lead={c.leads.trouble}>
      <div className="divide-y divide-border rounded-lg border border-border bg-surface">
        {x.list.map((f) => (
          <Fold key={f.q} title={f.q} bare testId="trouble-item">
            <dl className="mb-3 grid gap-3 md:grid-cols-2">
              {(['tool', 'event'] as const).map((k) => (
                <div key={k} className="rounded-md border border-border bg-bg/40 px-3 py-2.5">
                  <dt className="mb-1 text-xs font-semibold text-fg">{x[k]}</dt>
                  <dd>
                    <P text={f[k]} />
                  </dd>
                </div>
              ))}
            </dl>
            {f.see && <See to={f.see} from="organizer" />}
          </Fold>
        ))}
      </div>
    </Chapter>
  );
}
