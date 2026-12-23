import { LIMITS, stepSource } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { Button, Checkbox, Field, NumberInput, Section, Select, StatusIcon, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { sectionAnchor, setAnchor, useEditor } from '../context';
import { SIDE_VALUES, issueMessage, sideText, sideToValue, valueToSide, type DescribeCtx, type SideValue } from '../describe';
import { DEFAULT_SIDE, NO_SIDE, setCountOf, sidesDrafted, syncSides } from '../model';

export function SetsSection() {
  const { t, lang } = useI18n();
  const { state, ruleset, update, updateRuleset, preview, issuesAtSet, teamName, blockName } = useEditor();
  const c: DescribeCtx = { t, lang, teamName, blockName };
  const setCount = setCountOf(state);
  const sides = syncSides(state.ruleset.sides, setCount);
  const sources = preview.ok ? preview.value.setSources : [];
  const drafted = sidesDrafted(sides);

  /** The step's number in its phase's list, with the round when the phase repeats. */
  const stepText = (blockId: string, stepIndex: number): string => {
    const p = ruleset.blocks.find((b) => b.id === blockId);
    if (p?.type !== 'phase' || !p.repeat || p.repeat.times < 2) return String(stepIndex + 1);
    const { step, run } = stepSource(p, stepIndex);
    return t('editor.sets.stepRound', { step: step + 1, round: run + 1 });
  };

  const setSide = (i: number, v: SideValue) =>
    updateRuleset((r) => {
      const next = syncSides(r.sides, setCount);
      next[i] = valueToSide(v);
      return { ...r, sides: next };
    });

  const setDrafted = (on: boolean) =>
    updateRuleset((r) => ({ ...r, sides: Array.from({ length: setCount }, () => ({ ...(on ? DEFAULT_SIDE : NO_SIDE) })) }));

  return (
    <Section id={sectionAnchor('sets')} title={t('editor.sec.sets')} description={<>{t('editor.sets.desc')} <GuideLink to="sides">{t('guide.link.sides')}</GuideLink></>}>
      <div className="mb-3">
        <Checkbox label={t('editor.sets.draftSides')} checked={drafted} onChange={setDrafted} />
        {!drafted && <p className="mt-1 text-xs text-muted">{t('editor.sets.sidesOff')}</p>}
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        {state.seq === 'custom' ? (
          <Field label={t('editor.seq.setCount')}>
            {({ id }) => (
              <NumberInput
                id={id}
                className="w-24"
                value={state.ruleset.setCount}
                min={1}
                max={LIMITS.maxSets}
                onValue={(n) => updateRuleset((r) => ({ ...r, setCount: n, sides: syncSides(r.sides, n) }))}
              />
            )}
          </Field>
        ) : (
          <p className="text-sm">
            <span className="text-muted">{t('editor.seq.setCount')}: </span>
            <span className="font-semibold tabular-nums">{setCount}</span>
            <span className="ml-2 text-xs text-muted">{t('editor.sets.fromSimple')}</span>
          </p>
        )}
        {drafted && setCount > 1 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => update((s) => ({ ...s, ruleset: { ...s.ruleset, sides: Array.from({ length: setCount }, () => ({ ...sides[0]! })) } }))}
          >
            {t('editor.sets.applyFirst')}
          </Button>
        )}
      </div>
      <ol className="grid gap-1.5">
        {sides.map((side, i) => {
          const src = sources.find((s) => s.setIndex === i);
          const issues = issuesAtSet(i);
          const err = issues.some((x) => x.severity === 'error');
          const id = `side-${i}`;
          return (
            <li
              key={i}
              id={setAnchor(i)}
              tabIndex={-1}
              className={cx('scroll-mt-24 rounded-md border bg-bg/40 px-2.5 py-2', err ? 'border-ban/60' : 'border-border')}
            >
              <div className={cx('grid items-center gap-x-3 gap-y-1', drafted ? 'sm:grid-cols-[4.5rem_1fr_minmax(0,22rem)]' : 'sm:grid-cols-[4.5rem_1fr]')}>
                <label htmlFor={id} className="text-sm font-semibold">
                  {t('editor.where.set', { n: i + 1 })}
                </label>
                <p className="text-xs text-muted">
                  {src
                    ? t(src.kind === 'pick' ? 'editor.sets.fromPick' : 'editor.sets.fromLast', { block: blockName(src.blockId), step: stepText(src.blockId, src.stepIndex) })
                    : preview.ok
                      ? t('editor.sets.noSource')
                      : ''}
                </p>
                {drafted && (
                  <Select id={id} value={sideToValue(side)} onChange={(e) => setSide(i, e.target.value as SideValue)} invalid={err}>
                    {SIDE_VALUES.map((v) => (
                      <option key={v} value={v}>
                        {sideText(v, c)}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
              {issues.length > 0 && (
                <ul className="mt-1 grid gap-0.5">
                  {issues.map((x, k) => (
                    <li key={k} className={cx('flex items-start gap-1.5 text-xs', x.severity === 'error' ? 'text-ban' : 'text-warn')}>
                      <StatusIcon tone={x.severity === 'error' ? 'error' : 'warn'} className="mt-px size-3.5" />
                      {issueMessage(x, c)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
