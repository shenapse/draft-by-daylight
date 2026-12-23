// "Team vs Team" with adjustable numbers: the steps, time and problems follow at once, and the
// result can be taken to the template editor.
import { useMemo, type ReactNode } from 'react';
import { hasErrors, localName, sortByLocalName, type RulesetIssue } from '@pb/core';
import { Button, cx, Field, IconCheck, IconDown, IconPlus, Notice, NumberInput, Portrait, Segmented, Select } from '../components/ui';
import { issueMessage, issueWhere, type DescribeCtx } from '../editor/describe';
import { blockTitle } from '../editor/model';
import { useI18n } from '../i18n';
import { roster, rosterIndex } from '../lib/roster';
import { BASE_POOL, INITIAL_BUILDER, MAX_BANS, MAX_KILLERS, SET_COUNTS, builderPlan, builderPool, templateStateFrom, type BuilderState } from './builderState';
import { GUIDE_COMMON, estimate } from './common';
import { DraftFlow } from './DraftFlow';
import type { RoomContent } from './roomContent';
import { Rich } from './Rich';

export function TeamBuilder({
  c,
  state,
  onChange,
  onOpen,
}: {
  c: RoomContent;
  state: BuilderState;
  onChange: (s: BuilderState) => void;
  onOpen: (s: ReturnType<typeof templateStateFrom>) => void;
}) {
  const { t, lang } = useI18n();
  const b = c.builder;
  const { kind, setCount, bansPerTeam, size } = state;
  const pool = useMemo(() => builderPool(state), [state]);
  const plan = useMemo(() => builderPlan(state), [state]);
  const common = GUIDE_COMMON[lang];
  const set = (patch: Partial<BuilderState>) => onChange({ ...state, ...patch });

  const errors = plan.issues.filter((i) => i.severity === 'error');
  const warnings = plan.issues.filter((i) => i.severity === 'warning');
  const broken = hasErrors(plan.issues);
  const d: DescribeCtx = { t, lang, teamName: (s) => t(`side.${s}`), blockName: (id) => blockTitle(plan.ruleset.blocks, id, t) };
  const describe = (i: RulesetIssue) => [issueWhere(i, d), issueMessage(i, d)].filter(Boolean).join(lang === 'ja' ? '：' : ': ');

  const bans = plan.stages.filter((s) => s.kind === 'bans' || s.kind === 'extraBans');
  const first = bans.reduce((n, s) => n + s.first, 0);
  const second = bans.reduce((n, s) => n + s.second, 0);
  const lastBan = bans.at(-1)?.steps.at(-1)?.role;

  return (
    <div className="space-y-4" data-testid="team-builder">
      <div className="grid gap-4 rounded-lg border border-accent/50 bg-accent/10 p-3 sm:grid-cols-3 sm:p-4">
        <Field label={b.sets} hint={b.initial(b.bestOf(INITIAL_BUILDER.setCount))}>
          {({ id, describedBy }) => (
            <Select id={id} aria-describedby={describedBy} value={setCount} onChange={(e) => set({ setCount: Number(e.target.value) })}>
              {SET_COUNTS.map((n) => (
                <option key={n} value={n}>
                  {b.bestOf(n)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Stepper c={c} label={b.pool} unit={b.poolUnit} value={size} min={1} max={MAX_KILLERS} initial={INITIAL_BUILDER.size} onValue={(n) => set({ size: n })} />
        <Stepper c={c} label={b.bans} unit={b.bansUnit} value={bansPerTeam} min={0} max={MAX_BANS} initial={INITIAL_BUILDER.bansPerTeam} onValue={(n) => set({ bansPerTeam: n })} />
        <div className="sm:col-span-3">
          <Button size="sm" onClick={() => onChange(INITIAL_BUILDER)} data-testid="builder-reset">
            {b.reset}
          </Button>
        </div>
      </div>

      <div role="status" className="space-y-2">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Figure label={b.actions} testId="builder-actions">
            {common.actions(plan.actions)}
          </Figure>
          <Figure label={b.time} testId="builder-time">
            {estimate(common, plan.actions)}
          </Figure>
          <Figure label={b.extra} testId="builder-extra" bad={plan.extraBans < 0}>
            {b.extraValue(plan.extraBans)}
          </Figure>
        </dl>
        {broken ? (
          <Notice tone="error">
            {plan.extraBans < 0 && <p className="font-medium">{t('editor.simple.poolTooSmall', { need: -plan.extraBans })}</p>}
            <ul className="text-xs text-muted" data-testid="builder-errors">
              {errors.map((i, k) => (
                <li key={k}>{describe(i)}</li>
              ))}
            </ul>
          </Notice>
        ) : (
          <Notice tone="ok">
            <p>{b.ok}</p>
            <p className="text-xs text-muted">{b.formula(size, 2 * bansPerTeam, setCount, plan.extraBans)}</p>
          </Notice>
        )}
        {!broken && warnings.length > 0 && (
          <Notice tone="warn">
            {warnings.map((i, k) => (
              <p key={k}>{describe(i)}</p>
            ))}
            <p className="text-xs text-muted">
              <Rich text={b.manyExtra} />
            </p>
          </Notice>
        )}
        {!broken && first !== second && <Notice tone="warn">{b.uneven(first, second)}</Notice>}
        {!broken && lastBan && <Notice>{b.lastBy(lastBan, setCount)}</Notice>}
      </div>
      <p className="text-xs text-faint">{b.timeNote}</p>

      <DraftFlow plan={plan} text={c.flow} />

      <PoolChooser c={c} pool={pool} onChange={(next) => set({ chosen: next, size: next.length })} />

      <div className="rounded-lg border border-border bg-surface-2 p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-sm font-medium">{b.settings}</span>
          <Segmented
            label={b.settings}
            value={kind}
            options={[
              { value: 'team', label: b.team },
              { value: 'duel', label: b.duel },
            ]}
            onChange={(v) => set({ kind: v })}
          />
          <span className="text-xs text-muted">{b.settingsHint}</span>
        </div>
        <Button
          variant="primary"
          size="lg"
          className="max-sm:w-full max-sm:!px-3 max-sm:!whitespace-normal"
          disabled={broken}
          aria-describedby="builder-save-hint"
          onClick={() => onOpen(templateStateFrom(plan.ruleset, b.templateName(kind, setCount, size, bansPerTeam), kind, plan.simple))}
          data-testid="builder-save"
        >
          {b.save}
        </Button>
        <p id="builder-save-hint" className="mt-2 text-xs text-muted">
          {broken ? b.saveBlocked : b.saveHint}
        </p>
      </div>
    </div>
  );
}

function Figure({ label, children, bad, testId }: { label: string; children: ReactNode; bad?: boolean; testId: string }) {
  return (
    <div className={cx('rounded-md border bg-bg/40 px-3 py-2', bad ? 'border-ban/60' : 'border-border')}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums" data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}

function Stepper({
  c,
  label,
  unit,
  value,
  min,
  max,
  initial,
  onValue,
}: {
  c: RoomContent;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  initial: number;
  onValue: (n: number) => void;
}) {
  const b = c.builder;
  return (
    <Field label={label} hint={b.initial(String(initial))}>
      {({ id, describedBy }) => (
        <div className="flex items-center gap-1.5">
          <Button aria-label={b.less(label)} className="!px-2.5" disabled={value <= min} onClick={() => onValue(value - 1)}>
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M3 8h10" />
            </svg>
          </Button>
          <NumberInput id={id} aria-describedby={describedBy} className="w-16 text-center" value={value} min={min} max={max} onValue={onValue} />
          <Button aria-label={b.more(label)} className="!px-2.5" disabled={value >= max} onClick={() => onValue(value + 1)}>
            <IconPlus />
          </Button>
          <span className="text-xs text-muted">{unit}</span>
        </div>
      )}
    </Field>
  );
}

/** Exactly which killers are in, what differs from the initial 25, and a grid to change them. */
function PoolChooser({ c, pool, onChange }: { c: RoomContent; pool: readonly string[]; onChange: (pool: string[]) => void }) {
  const { lang } = useI18n();
  const b = c.builder;
  const chosen = useMemo(() => new Set(pool), [pool]);
  const all = useMemo(() => sortByLocalName(roster.killers, lang), [lang]);
  const names = (ids: readonly string[]) => ids.map((id) => localName(rosterIndex.killer(id)!, lang)).join(lang === 'ja' ? '、' : ', ');
  const removed = BASE_POOL.filter((k) => !chosen.has(k));
  const added = pool.filter((k) => !BASE_POOL.includes(k));

  return (
    <section aria-labelledby="builder-pool-h" className="space-y-2">
      <h4 id="builder-pool-h" className="text-sm font-semibold">
        {b.killers(pool.length)}
      </h4>
      <ul className="flex flex-wrap gap-1.5" data-testid="builder-pool">
        {all
          .filter((k) => chosen.has(k.id))
          .map((k) => (
            <li key={k.id} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg/40 py-0.5 pr-2 pl-0.5 text-xs">
              <Portrait src={k.icon ?? k.portrait} name={k.name} className="size-7" />
              {localName(k, lang)}
            </li>
          ))}
      </ul>
      <div className="text-xs text-muted" data-testid="builder-pool-diff">
        {!removed.length && !added.length && <p>{b.same}</p>}
        {removed.length > 0 && (
          <p>
            <span className="font-semibold text-fg">{b.removed}</span> {names(removed)}
          </p>
        )}
        {added.length > 0 && (
          <p>
            <span className="font-semibold text-fg">{b.added}</span> {names(added)}
          </p>
        )}
      </div>
      <details className="group rounded-md border border-border">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
          {b.swap}
          <IconDown className="size-4 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-border p-3">
          <p className="mb-2 text-xs text-muted">{b.swapHint}</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-1.5">
            {all.map((k) => {
              const on = chosen.has(k.id);
              return (
                <li key={k.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    // One killer is the least a pool can have here.
                    disabled={on && pool.length === 1}
                    onClick={() => onChange(on ? pool.filter((x) => x !== k.id) : [...pool, k.id])}
                    className={cx(
                      'flex h-full w-full items-center gap-1.5 rounded-md border p-1 text-left text-xs',
                      on ? 'border-fg/60 bg-surface-2' : 'border-border bg-bg text-muted hover:border-border-strong',
                    )}
                  >
                    <Portrait src={k.icon ?? k.portrait} name={k.name} className="size-8" dimmed={!on} />
                    <span className="min-w-0 flex-1">{localName(k, lang)}</span>
                    {on && <IconCheck className="size-3.5 text-pick-text" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </details>
    </section>
  );
}
