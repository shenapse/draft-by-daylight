import { useState, type ReactNode } from 'react';
import {
  LIMITS,
  stepCount,
  stepSource,
  type Block,
  type ClashRule,
  type FirstSource,
  type PhaseBlock,
  type Repeat,
  type Right,
  type RightsBlock,
  type Role,
  type RulesetIssue,
  type Step,
  type TeamSlot,
} from '@pb/core';
import {
  Button,
  Field,
  IconButton,
  IconDown,
  IconDuplicate,
  IconPlus,
  IconTrash,
  IconUp,
  NumberInput,
  Segmented,
  Select,
  StatusIcon,
  TextInput,
  cx,
} from '../../components/ui';
import { useI18n, type TFn } from '../../i18n';
import { blockAnchor, stepAnchor, useEditor } from '../context';
import { issueMessage, type DescribeCtx } from '../describe';
import { nextBlockId, phasesOf, syncSides, totalSteps } from '../model';

const move = <T,>(xs: readonly T[], i: number, d: -1 | 1): T[] => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return [...xs];
  const out = [...xs];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
};

export function CustomSequence() {
  const { t } = useI18n();
  const { state, updateRuleset } = useEditor();
  const blocks = state.ruleset.blocks;
  const full = blocks.length >= LIMITS.maxBlocks;

  const add = (type: 'phase' | 'rights') =>
    updateRuleset((r) => {
      const phases = phasesOf(r.blocks);
      const block: Block =
        type === 'phase'
          ? { type: 'phase', id: nextBlockId(r.blocks, 'p'), first: { type: 'toss' }, steps: [] }
          : {
              type: 'rights',
              id: nextBlockId(r.blocks, 'r'),
              rights: [
                { kind: 'chooseFirst', phaseId: phases[0]?.id ?? 'p1' },
                { kind: 'goSecond', phaseId: phases[1]?.id ?? phases[0]?.id ?? 'p1' },
              ],
              clash: { type: 'toss' },
            };
      // A rights request usually comes before the phases it decides.
      return { ...r, blocks: type === 'rights' ? [block, ...r.blocks] : [...r.blocks, block] };
    });

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('editor.seq.setCount')} hint={t('editor.seq.setCountHint')}>
          {({ id, describedBy }) => (
            <NumberInput
              id={id}
              aria-describedby={describedBy}
              className="w-24"
              value={state.ruleset.setCount}
              min={1}
              max={LIMITS.maxSets}
              onValue={(n) => updateRuleset((r) => ({ ...r, setCount: n, sides: syncSides(r.sides, n) }))}
            />
          )}
        </Field>
        <p className="pb-1 text-xs text-muted tabular-nums">
          {t('editor.seq.totals', { blocks: blocks.length, maxBlocks: LIMITS.maxBlocks, steps: totalSteps(blocks), maxSteps: LIMITS.maxTotalSteps })}
        </p>
      </div>

      {blocks.length === 0 && <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted">{t('editor.seq.empty')}</p>}
      <ol className="grid gap-3">
        {blocks.map((b, i) => (
          <li key={b.id}>
            <BlockCard block={b} index={i} count={blocks.length} />
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => add('phase')} disabled={full}>
          <IconPlus />
          {t('editor.seq.addPhase')}
        </Button>
        <Button onClick={() => add('rights')} disabled={full}>
          <IconPlus />
          {t('editor.seq.addRights')}
        </Button>
      </div>
    </div>
  );
}

function useDescribeCtx(): DescribeCtx {
  const { t, lang } = useI18n();
  const { teamName, blockName } = useEditor();
  return { t, lang, teamName, blockName };
}

function IssueList({ issues }: { issues: RulesetIssue[] }) {
  const c = useDescribeCtx();
  const { t } = c;
  if (!issues.length) return null;
  return (
    <ul className="mt-1 grid gap-0.5">
      {issues.map((i, k) => (
        <li key={k} className={cx('flex items-start gap-1.5 text-xs', i.severity === 'error' ? 'text-ban' : 'text-warn')}>
          <StatusIcon tone={i.severity === 'error' ? 'error' : 'warn'} className="mt-px size-3.5" />
          <span>
            {i.run !== undefined && `${t('editor.where.round', { n: i.run + 1 })}: `}
            {issueMessage(i, c)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ----------------------------------------------------------------------------- block card

function BlockCard({ block, index, count }: { block: Block; index: number; count: number }) {
  const { t } = useI18n();
  const { updateRuleset, issuesAt, blockName } = useEditor();
  const issues = issuesAt(block.id);
  const hasError = issues.some((i) => i.severity === 'error');
  const name = blockName(block.id);

  const replace = (f: (b: Block) => Block) => updateRuleset((r) => ({ ...r, blocks: r.blocks.map((x) => (x.id === block.id ? f(x) : x)) }));
  const moveBy = (d: -1 | 1) => updateRuleset((r) => ({ ...r, blocks: move(r.blocks, index, d) }));
  const duplicate = () =>
    updateRuleset((r) => {
      if (r.blocks.length >= LIMITS.maxBlocks) return r;
      const copy = { ...structuredClone(block), id: nextBlockId(r.blocks, block.type === 'phase' ? 'p' : 'r') };
      const blocks = [...r.blocks];
      blocks.splice(index + 1, 0, copy);
      return { ...r, blocks };
    });
  const remove = () => updateRuleset((r) => ({ ...r, blocks: r.blocks.filter((x) => x.id !== block.id) }));

  return (
    <article
      id={blockAnchor(block.id)}
      tabIndex={-1}
      aria-label={name}
      className={cx('scroll-mt-20 rounded-md border bg-bg/40', hasError ? 'border-ban/60' : 'border-border')}
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-2.5 py-2">
        <span className="inline-flex size-6 items-center justify-center rounded bg-surface-3 text-xs font-semibold tabular-nums">{index + 1}</span>
        <span
          className={cx(
            'rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase',
            block.type === 'phase' ? 'bg-surface-3 text-fg' : 'bg-focus/15 text-focus',
          )}
        >
          {t(block.type === 'phase' ? 'editor.block.phase' : 'editor.block.rights')}
        </span>
        <label className="sr-only" htmlFor={`label-${block.id}`}>
          {t('editor.block.label')}
        </label>
        <TextInput
          id={`label-${block.id}`}
          value={block.label ?? ''}
          maxLength={LIMITS.labelMax}
          placeholder={name}
          onChange={(e) => replace((b) => ({ ...b, label: e.target.value || undefined }))}
          className="h-8 max-w-64 min-w-32 flex-1"
        />
        <span className="text-[11px] text-faint" title={t('editor.block.idHint')}>
          ID {block.id}
        </span>
        <div className="ml-auto flex items-center">
          <IconButton label={t('editor.moveUp')} onClick={() => moveBy(-1)} disabled={index === 0}>
            <IconUp />
          </IconButton>
          <IconButton label={t('editor.moveDown')} onClick={() => moveBy(1)} disabled={index === count - 1}>
            <IconDown />
          </IconButton>
          <IconButton label={t('editor.duplicate')} onClick={duplicate}>
            <IconDuplicate />
          </IconButton>
          <IconButton label={t('editor.block.remove', { name })} onClick={remove} className="hover:text-ban">
            <IconTrash />
          </IconButton>
        </div>
      </header>
      <div className="p-2.5">
        <IssueList issues={issues} />
        {block.type === 'phase' ? (
          <PhaseBody block={block} index={index} replace={(f) => replace((b) => (b.type === 'phase' ? f(b) : b))} />
        ) : (
          <RightsBody block={block} index={index} replace={(f) => replace((b) => (b.type === 'rights' ? f(b) : b))} />
        )}
      </div>
    </article>
  );
}

// ----------------------------------------------------------------------------- shared selects

function TeamSelect({ id, value, onChange }: { id?: string; value: TeamSlot; onChange: (t: TeamSlot) => void }) {
  const { teamName } = useEditor();
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value as TeamSlot)} className="w-auto min-w-32">
      <option value="team1">{teamName('team1')}</option>
      <option value="team2">{teamName('team2')}</option>
    </Select>
  );
}

/** Phases to refer to; `before` limits the list to phases earlier than that block index. */
function PhaseSelect({
  id,
  value,
  onChange,
  exclude,
  label,
}: {
  id?: string;
  value: string;
  onChange: (id: string) => void;
  exclude?: string;
  label?: string;
}) {
  const { t } = useI18n();
  const { state, blockName } = useEditor();
  const phases = phasesOf(state.ruleset.blocks).filter((p) => p.id !== exclude);
  const missing = !phases.some((p) => p.id === value);
  return (
    <Select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="w-auto min-w-36" invalid={missing}>
      {missing && <option value={value}>{t('editor.phaseMissing')}</option>}
      {phases.map((p) => (
        <option key={p.id} value={p.id}>
          {blockName(p.id)}
        </option>
      ))}
    </Select>
  );
}

function Row({ label, htmlFor, children }: { label: ReactNode; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-1 sm:grid-cols-[9rem_1fr] sm:gap-3">
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted">
        {label}
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

// ----------------------------------------------------------------------------- phase

type FirstType = FirstSource['type'];
const FIRST_TYPES: readonly FirstType[] = ['team', 'toss', 'choice', 'right', 'samePhase', 'oppositePhase'];

function defaultFirst(type: FirstType, blocks: readonly Block[], index: number, self: string): FirstSource {
  const earlier = phasesOf(blocks.slice(0, index));
  const ref = earlier[earlier.length - 1]?.id ?? phasesOf(blocks).find((p) => p.id !== self)?.id ?? self;
  switch (type) {
    case 'team':
      return { type: 'team', team: 'team1' };
    case 'toss':
      return { type: 'toss' };
    case 'choice':
      return { type: 'choice', chooser: { type: 'toss' } };
    case 'right':
      return { type: 'right' };
    case 'samePhase':
      return { type: 'samePhase', phaseId: ref };
    case 'oppositePhase':
      return { type: 'oppositePhase', phaseId: ref };
  }
}

function PhaseBody({ block, index, replace }: { block: PhaseBlock; index: number; replace: (f: (b: PhaseBlock) => PhaseBlock) => void }) {
  const { t } = useI18n();
  const { state } = useEditor();
  const f = block.first;
  const fid = `first-${block.id}`;
  const timerMode = block.timerSec === undefined ? 'default' : block.timerSec === null ? 'off' : 'custom';

  return (
    <div className="grid gap-2.5">
      <Row label={t('editor.phase.first')} htmlFor={fid}>
        <Select
          id={fid}
          value={f.type}
          onChange={(e) => replace((b) => ({ ...b, first: defaultFirst(e.target.value as FirstType, state.ruleset.blocks, index, b.id) }))}
          className="w-auto min-w-48"
        >
          {FIRST_TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`editor.first.${x}`)}
            </option>
          ))}
        </Select>
        {f.type === 'team' && <TeamSelect value={f.team} onChange={(team) => replace((b) => ({ ...b, first: { type: 'team', team } }))} />}
        {f.type === 'choice' && (
          <>
            <span className="text-xs text-muted">{t('editor.first.chooser')}</span>
            <Select
              aria-label={t('editor.first.chooser')}
              value={f.chooser.type === 'toss' ? 'toss' : f.chooser.team}
              onChange={(e) => {
                const v = e.target.value;
                replace((b) => ({ ...b, first: { type: 'choice', chooser: v === 'toss' ? { type: 'toss' } : { type: 'team', team: v as TeamSlot } } }));
              }}
              className="w-auto min-w-40"
            >
              <ChooserOptions />
            </Select>
          </>
        )}
        {(f.type === 'samePhase' || f.type === 'oppositePhase') && (
          <PhaseSelect
            label={t(`editor.first.${f.type}`)}
            value={f.phaseId}
            exclude={block.id}
            onChange={(phaseId) => replace((b) => ({ ...b, first: { type: f.type, phaseId } }))}
          />
        )}
      </Row>
      <p className="-mt-1 text-xs text-faint sm:pl-[calc(9rem+0.75rem)]">{t(`editor.first.${f.type}.hint`)}</p>

      <Row label={t('editor.phase.timer')} htmlFor={`timer-${block.id}`}>
        <Select
          id={`timer-${block.id}`}
          value={timerMode}
          onChange={(e) => {
            const v = e.target.value;
            replace((b) => {
              const { timerSec: _drop, ...rest } = b;
              if (v === 'default') return rest;
              return { ...rest, timerSec: v === 'off' ? null : (state.ruleset.timer.defaultSec ?? 30) };
            });
          }}
          className="w-auto min-w-40"
        >
          <option value="default">{t('editor.phase.timerDefault')}</option>
          <option value="off">{t('editor.phase.timerOff')}</option>
          <option value="custom">{t('editor.phase.timerCustom')}</option>
        </Select>
        {timerMode === 'custom' && (
          <>
            <NumberInput
              aria-label={t('editor.phase.timerSec')}
              className="w-24"
              value={block.timerSec ?? 30}
              min={LIMITS.timerMinSec}
              max={LIMITS.timerMaxSec}
              onValue={(n) => replace((b) => ({ ...b, timerSec: n }))}
            />
            <span className="text-sm text-muted">{t('editor.unit.secPerAction')}</span>
          </>
        )}
      </Row>

      <RepeatRow block={block} replace={replace} />
      <StepList block={block} replace={replace} />
    </div>
  );
}

/** How many times the phase's steps run, and whether First and Second trade places each round. */
function RepeatRow({ block, replace }: { block: PhaseBlock; replace: (f: (b: PhaseBlock) => PhaseBlock) => void }) {
  const { t } = useI18n();
  const { state } = useEditor();
  const steps = block.steps.length;
  const times = block.repeat?.times ?? 1;
  const swap = block.repeat?.swap ?? false;
  const otherSteps = totalSteps(state.ruleset.blocks) - stepCount(block);
  const room = Math.min(LIMITS.maxStepsPerPhase, LIMITS.maxTotalSteps - otherSteps);
  const max = Math.max(times, Math.min(LIMITS.maxRepeat, steps ? Math.floor(room / steps) : LIMITS.maxRepeat));
  const id = `repeat-${block.id}`;
  const set = (patch: Partial<Repeat>) =>
    replace((b) => {
      const { repeat, ...rest } = b;
      const next: Repeat = { times: 1, swap: false, ...repeat, ...patch };
      // Keep the swap choice while the count passes through 1 (typing "12").
      return next.times === 1 && !next.swap ? rest : { ...rest, repeat: next };
    });
  return (
    <>
      <Row label={t('editor.repeat.label')} htmlFor={id}>
        <NumberInput id={id} aria-describedby={`${id}-hint`} className="w-20" value={times} min={1} max={max} onValue={(n) => set({ times: n })} />
        <span className="text-sm text-muted">{t('editor.repeat.unit', { n: times })}</span>
        {times > 1 && (
          <Select aria-label={t('editor.repeat.order')} value={swap ? 'swap' : 'same'} onChange={(e) => set({ swap: e.target.value === 'swap' })} className="w-auto min-w-56">
            <option value="same">{t('editor.repeat.same')}</option>
            <option value="swap">{t('editor.repeat.swap')}</option>
          </Select>
        )}
      </Row>
      <p id={`${id}-hint`} className="-mt-1 text-xs text-faint sm:pl-[calc(9rem+0.75rem)]">
        {times > 1 ? t('editor.repeat.hint', { steps, times, total: steps * times }) : t('editor.repeat.hintOnce')}
      </p>
    </>
  );
}

function ChooserOptions() {
  const { t } = useI18n();
  const { teamName } = useEditor();
  return (
    <>
      <option value="toss">{t('editor.first.chooserToss')}</option>
      <option value="team1">{teamName('team1')}</option>
      <option value="team2">{teamName('team2')}</option>
    </>
  );
}

// ----------------------------------------------------------------------------- steps

type StepType = Step['type'];
const STEP_TYPES: readonly StepType[] = ['ban', 'pick', 'randomBan', 'lastKiller'];

function convertStep(s: Step, type: StepType): Step {
  const actor: Role = s.type === 'ban' || s.type === 'pick' ? s.actor : 'first';
  switch (type) {
    case 'ban':
      return { type: 'ban', actor };
    case 'pick':
      return { type: 'pick', actor };
    case 'randomBan':
      return { type: 'randomBan' };
    case 'lastKiller':
      return { type: 'lastKiller', credit: s.type === 'lastKiller' ? s.credit : 'lastBanner' };
  }
}

function stepTone(s: Step): string {
  if (s.type === 'ban') return 'border-l-ban';
  if (s.type === 'pick' || s.type === 'lastKiller') return 'border-l-pick';
  return 'border-l-faint';
}

function StepList({ block, replace }: { block: PhaseBlock; replace: (f: (b: PhaseBlock) => PhaseBlock) => void }) {
  const { t } = useI18n();
  const { issuesAt, state, preview } = useEditor();
  const steps = block.steps;
  // Every step added here runs once per round.
  const times = block.repeat?.times ?? 1;
  const maxSteps = Math.floor(LIMITS.maxStepsPerPhase / times);
  const phaseFull = steps.length >= maxSteps;
  const totalFull = totalSteps(state.ruleset.blocks) + times > LIMITS.maxTotalSteps;
  const full = phaseFull || totalFull;
  const setSteps = (f: (s: Step[]) => Step[]) => replace((b) => ({ ...b, steps: f(b.steps) }));
  const add = (s: Step[]) => setSteps((xs) => [...xs, ...s].slice(0, maxSteps));

  // Which sets each pick / last-killer step fills, and killers left after it, per round (from the preview).
  const fills = new Map<number, number[]>();
  const remaining = new Map<number, number[]>();
  const push = (m: Map<number, number[]>, flat: number, v: number) => {
    const { step } = stepSource(block, flat);
    m.set(step, [...(m.get(step) ?? []), v]);
  };
  if (preview.ok) {
    for (const it of preview.value.items) {
      if (it.blockId !== block.id || it.stepIndex === undefined) continue;
      if ((it.kind === 'pick' || it.kind === 'lastKiller') && it.setIndex !== undefined) push(fills, it.stepIndex, it.setIndex);
      if (it.kind === 'ban' || it.kind === 'pick' || it.kind === 'randomBan' || it.kind === 'lastKiller') push(remaining, it.stepIndex, it.remainingAfter);
    }
  }

  return (
    <div className="mt-1">
      <h4 className="mb-1.5 text-xs font-medium text-muted">{t('editor.steps.title', { n: steps.length })}</h4>
      {steps.length === 0 ? (
        <p className="mb-2 rounded border border-dashed border-border p-2 text-center text-xs text-muted">{t('editor.steps.empty')}</p>
      ) : (
        <ol className="mb-2 grid gap-1">
          {steps.map((s, i) => {
            const issues = issuesAt(block.id, i);
            const err = issues.some((x) => x.severity === 'error');
            const sets = fills.get(i);
            const rem = remaining.get(i);
            return (
              <li
                key={i}
                id={stepAnchor(block.id, i)}
                tabIndex={-1}
                className={cx('scroll-mt-24 rounded border border-l-4 bg-surface px-2 py-1', stepTone(s), err ? 'border-ban/60' : 'border-border')}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="w-5 text-right text-xs text-faint tabular-nums">{i + 1}</span>
                  <Select
                    aria-label={t('editor.steps.type', { n: i + 1 })}
                    value={s.type}
                    onChange={(e) => setSteps((xs) => xs.map((x, k) => (k === i ? convertStep(x, e.target.value as StepType) : x)))}
                    className="h-7 w-auto min-w-28 text-xs"
                  >
                    {STEP_TYPES.map((x) => (
                      <option key={x} value={x}>
                        {t(`editor.step.${x}`)}
                      </option>
                    ))}
                  </Select>
                  {(s.type === 'ban' || s.type === 'pick') && (
                    <Segmented<Role>
                      size="sm"
                      label={t('editor.steps.actor', { n: i + 1 })}
                      value={s.actor}
                      onChange={(actor) => setSteps((xs) => xs.map((x, k) => (k === i ? { ...s, actor } : x)))}
                      options={[
                        { value: 'first', label: t('editor.role.first') },
                        { value: 'second', label: t('editor.role.second') },
                      ]}
                    />
                  )}
                  {s.type === 'lastKiller' && (
                    <>
                      <span className="text-xs text-muted">{t('editor.step.credit')}</span>
                      <Select
                        aria-label={t('editor.step.credit')}
                        value={s.credit}
                        onChange={(e) =>
                          setSteps((xs) => xs.map((x, k) => (k === i ? { type: 'lastKiller', credit: e.target.value as 'lastBanner' | 'other' | 'none' } : x)))
                        }
                        className="h-7 w-auto min-w-36 text-xs"
                      >
                        <option value="lastBanner">{t('editor.credit.lastBanner')}</option>
                        <option value="other">{t('editor.credit.other')}</option>
                        <option value="none">{t('editor.credit.none')}</option>
                      </Select>
                    </>
                  )}
                  <span className="text-[11px] text-muted tabular-nums">
                    {sets && <span className="mr-2 font-medium text-pick">→ {t('editor.where.set', { n: sets.map((n) => n + 1).join(', ') })}</span>}
                    {rem && t('editor.steps.left', { n: rem.length > 1 ? `${rem[0]}…${rem[rem.length - 1]}` : rem[0]! })}
                  </span>
                  <div className="ml-auto flex items-center">
                    <IconButton label={t('editor.steps.moveUp', { n: i + 1 })} onClick={() => setSteps((xs) => move(xs, i, -1))} disabled={i === 0}>
                      <IconUp />
                    </IconButton>
                    <IconButton label={t('editor.steps.moveDown', { n: i + 1 })} onClick={() => setSteps((xs) => move(xs, i, 1))} disabled={i === steps.length - 1}>
                      <IconDown />
                    </IconButton>
                    <IconButton
                      label={t('editor.steps.duplicate', { n: i + 1 })}
                      disabled={full}
                      onClick={() => setSteps((xs) => [...xs.slice(0, i + 1), { ...s }, ...xs.slice(i + 1)])}
                    >
                      <IconDuplicate />
                    </IconButton>
                    <IconButton label={t('editor.steps.remove', { n: i + 1 })} onClick={() => setSteps((xs) => xs.filter((_, k) => k !== i))} className="hover:text-ban">
                      <IconTrash />
                    </IconButton>
                  </div>
                </div>
                <IssueList issues={issues} />
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex flex-wrap gap-1">
        <AddStep disabled={full} onClick={() => add([{ type: 'ban', actor: 'first' }])} tone="ban">
          {t('editor.steps.addBan', { role: t('editor.role.first') })}
        </AddStep>
        <AddStep disabled={full} onClick={() => add([{ type: 'ban', actor: 'second' }])} tone="ban">
          {t('editor.steps.addBan', { role: t('editor.role.second') })}
        </AddStep>
        <AddStep disabled={full} onClick={() => add([{ type: 'pick', actor: 'first' }])} tone="pick">
          {t('editor.steps.addPick', { role: t('editor.role.first') })}
        </AddStep>
        <AddStep disabled={full} onClick={() => add([{ type: 'pick', actor: 'second' }])} tone="pick">
          {t('editor.steps.addPick', { role: t('editor.role.second') })}
        </AddStep>
        <AddStep disabled={full} onClick={() => add([{ type: 'randomBan' }])}>
          {t('editor.steps.addRandomBan')}
        </AddStep>
        <AddStep disabled={full} onClick={() => add([{ type: 'lastKiller', credit: 'lastBanner' }])} tone="pick">
          {t('editor.steps.addLastKiller')}
        </AddStep>
      </div>
      <PatternAdder disabled={full} onAdd={add} t={t} blockId={block.id} />
      {full && <p className="mt-1 text-xs text-warn">{t(phaseFull ? 'editor.steps.phaseFull' : 'editor.steps.totalFull', { max: phaseFull ? LIMITS.maxStepsPerPhase : LIMITS.maxTotalSteps })}</p>}
    </div>
  );
}

function AddStep({ children, onClick, disabled, tone }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: 'ban' | 'pick' }) {
  return (
    <Button size="sm" onClick={onClick} disabled={disabled} className={cx(tone === 'ban' && 'border-l-2 border-l-ban', tone === 'pick' && 'border-l-2 border-l-pick')}>
      <IconPlus className="size-3" />
      {children}
    </Button>
  );
}

/** Add several bans or picks at once from a pattern like "F S S F" (F = First, S = Second). */
function PatternAdder({ onAdd, disabled, t, blockId }: { onAdd: (s: Step[]) => void; disabled: boolean; t: TFn; blockId: string }) {
  const [text, setText] = useState('');
  const [type, setType] = useState<'ban' | 'pick'>('ban');
  const parsed = parsePattern(text);
  const invalid = text.trim() !== '' && parsed === null;
  const id = `pattern-${blockId}`;
  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed?.length) return;
        onAdd(parsed.map((actor) => ({ type, actor })));
        setText('');
      }}
    >
      <label htmlFor={id} className="text-xs text-muted">
        {t('editor.pattern.label')}
      </label>
      <Select aria-label={t('editor.pattern.type')} value={type} onChange={(e) => setType(e.target.value as 'ban' | 'pick')} className="h-7 w-auto text-xs">
        <option value="ban">{t('editor.step.ban')}</option>
        <option value="pick">{t('editor.step.pick')}</option>
      </Select>
      <TextInput
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="F S S F F S"
        invalid={invalid}
        aria-describedby={`${id}-hint`}
        className="h-7 w-40 font-mono text-xs"
      />
      <Button size="sm" type="submit" disabled={disabled || !parsed?.length}>
        {t('editor.pattern.add', { n: parsed?.length ?? 0 })}
      </Button>
      <span id={`${id}-hint`} className={cx('text-[11px]', invalid ? 'text-ban' : 'text-faint')}>
        {invalid ? t('editor.pattern.invalid') : t('editor.pattern.hint')}
      </span>
    </form>
  );
}

/** "FSSF", "F S S F", "A,B,B,A", "先後後先" → roles; null if any other character appears. */
export function parsePattern(text: string): Role[] | null {
  const out: Role[] = [];
  for (const ch of text.normalize('NFKC').toUpperCase()) {
    if (/[\s,、/|-]/.test(ch)) continue;
    if (ch === 'F' || ch === 'A' || ch === '1' || ch === '先') out.push('first');
    else if (ch === 'S' || ch === 'B' || ch === '2' || ch === '後') out.push('second');
    else return null;
  }
  return out;
}

// ----------------------------------------------------------------------------- rights

const RIGHT_KINDS: readonly Right['kind'][] = ['chooseFirst', 'goFirst', 'goSecond'];

function RightsBody({ block, replace }: { block: RightsBlock; index: number; replace: (f: (b: RightsBlock) => RightsBlock) => void }) {
  const { t } = useI18n();
  const setRight = (k: 0 | 1, patch: Partial<Right>) =>
    replace((b) => {
      const rights: [Right, Right] = [{ ...b.rights[0] }, { ...b.rights[1] }];
      rights[k] = { ...rights[k], ...patch };
      return { ...b, rights };
    });
  const clash = block.clash;
  const clashValue = clash.type === 'priority' ? `priority:${clash.team}` : clash.type;

  return (
    <div className="grid gap-2.5">
      <p className="text-xs text-muted">{t('editor.rights.desc')}</p>
      {([0, 1] as const).map((k) => (
        <Row key={k} label={t('editor.rights.right', { n: k + 1 })} htmlFor={`right-${block.id}-${k}`}>
          <Select
            id={`right-${block.id}-${k}`}
            value={block.rights[k].kind}
            onChange={(e) => setRight(k, { kind: e.target.value as Right['kind'] })}
            className="w-auto min-w-44"
          >
            {RIGHT_KINDS.map((x) => (
              <option key={x} value={x}>
                {t(`editor.right.${x}`)}
              </option>
            ))}
          </Select>
          <span className="text-xs text-muted">{t('editor.rights.in')}</span>
          <PhaseSelect label={t('editor.rights.phase', { n: k + 1 })} value={block.rights[k].phaseId} onChange={(phaseId) => setRight(k, { phaseId })} />
        </Row>
      ))}
      <Row label={t('editor.rights.clash')} htmlFor={`clash-${block.id}`}>
        <Select
          id={`clash-${block.id}`}
          value={clashValue}
          onChange={(e) => {
            const v = e.target.value;
            const next: ClashRule = v.startsWith('priority:') ? { type: 'priority', team: v.slice(9) as TeamSlot } : { type: v as 'toss' | 'resubmit' };
            replace((b) => ({ ...b, clash: next }));
          }}
          className="w-auto min-w-56"
        >
          <ClashOptions />
        </Select>
      </Row>
      <p className="-mt-1 text-xs text-faint sm:pl-[calc(9rem+0.75rem)]">{t(`editor.clash.${clash.type}.hint`)}</p>
    </div>
  );
}

function ClashOptions() {
  const { t } = useI18n();
  const { teamName } = useEditor();
  return (
    <>
      <option value="toss">{t('editor.clash.toss')}</option>
      <option value="priority:team1">{t('editor.clash.priority', { team: teamName('team1') })}</option>
      <option value="priority:team2">{t('editor.clash.priority', { team: teamName('team2') })}</option>
      <option value="resubmit">{t('editor.clash.resubmit')}</option>
    </>
  );
}
