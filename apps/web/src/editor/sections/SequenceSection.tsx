import { LIMITS, simpleExtraBans } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { Button, Field, Notice, NumberInput, Section, Segmented } from '../../components/ui';
import { useT } from '../../i18n';
import { sectionAnchor, useEditor } from '../context';
import { syncSides, tryEngine, type SeqMode } from '../model';
import { CustomSequence } from './CustomSequence';

export function SequenceSection() {
  const t = useT();
  const { state, update, ruleset, built } = useEditor();

  return (
    <Section
      id={sectionAnchor('sequence')}
      title={t('editor.sec.sequence')}
      description={
        <>
          {t('editor.seq.desc')} <GuideLink to={state.seq}>{t(`guide.link.${state.seq}`)}</GuideLink> <GuideLink to="recipes">{t('guide.link.recipes')}</GuideLink>
        </>
      }
      actions={
        <Segmented<SeqMode>
          label={t('editor.seq.mode')}
          value={state.seq}
          onChange={(v) => update((s) => ({ ...s, seq: v }))}
          options={[
            { value: 'simple', label: t('editor.seq.simple') },
            { value: 'custom', label: t('editor.seq.custom') },
          ]}
        />
      }
    >
      {state.seq === 'simple' ? (
        <SimpleForm />
      ) : (
        <CustomSequence />
      )}
      {state.seq === 'simple' && built && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <Button
            onClick={() =>
              update((s) => ({
                ...s,
                seq: 'custom',
                ruleset: { ...s.ruleset, blocks: structuredClone(ruleset.blocks), setCount: ruleset.setCount, sides: syncSides(s.ruleset.sides, ruleset.setCount) },
              }))
            }
          >
            {t('editor.seq.toCustom')}
          </Button>
          <span className="text-xs text-muted">{t('editor.seq.toCustomHint')}</span>
        </div>
      )}
    </Section>
  );
}

function SimpleForm() {
  const t = useT();
  const { state, update, built } = useEditor();
  const o = state.simple;
  const set = (patch: Partial<typeof o>) =>
    update((s) => {
      const simple = { ...s.simple, ...patch };
      return { ...s, simple, ruleset: { ...s.ruleset, sides: syncSides(s.ruleset.sides, simple.setCount) } };
    });
  const poolSize = state.ruleset.pool.length;
  const extra = tryEngine(() => simpleExtraBans({ bansPerTeam: o.bansPerTeam, setCount: o.setCount, poolSize }));
  const odd = o.setCount % 2 === 1;
  const pattern = o.order === 'alternating' ? t('editor.simple.patternAlt') : t('editor.simple.patternSnake');

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[auto_auto_1fr]">
        <Field label={t('editor.simple.bans')}>
          {({ id }) => <NumberInput id={id} className="w-24" value={o.bansPerTeam} min={0} max={Math.floor(LIMITS.maxPool / 2)} onValue={(n) => set({ bansPerTeam: n })} />}
        </Field>
        <Field label={t('editor.simple.sets')}>
          {({ id }) => <NumberInput id={id} className="w-24" value={o.setCount} min={1} max={LIMITS.maxSets} onValue={(n) => set({ setCount: n })} />}
        </Field>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-medium text-muted">{t('editor.simple.order')}</span>
          <Segmented
            className="self-start"
            label={t('editor.simple.order')}
            value={o.order}
            onChange={(v) => set({ order: v })}
            options={[
              { value: 'alternating', label: t('editor.simple.alternating') },
              { value: 'snake', label: t('editor.simple.snake') },
            ]}
          />
        </div>
      </div>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted">
        <li>{t('editor.simple.tossLine')}</li>
        <li>{t('editor.simple.orderLine', { pattern })}</li>
        <li>{t('editor.simple.countLine', { bans: o.bansPerTeam * 2, picks: odd ? o.setCount - 1 : o.setCount })}</li>
        <li>{t('editor.simple.sideLine')}</li>
      </ul>
      {!built && <Notice tone="error">{t('editor.engineUnavailable')}</Notice>}
      {odd && extra.ok && extra.value < 0 && (
        <Notice tone="error">{t('editor.simple.poolTooSmall', { need: -extra.value })}</Notice>
      )}
      {odd && extra.ok && extra.value >= 0 && extra.value <= 4 && (
        <Notice tone="info">{t('editor.simple.lastSet', { set: o.setCount, extra: extra.value })}</Notice>
      )}
      {odd && extra.ok && extra.value > 4 && (
        <Notice tone="warn">
          {t('editor.simple.manyExtra', { set: o.setCount, extra: extra.value, suggest: poolSize - extra.value })}
        </Notice>
      )}
    </div>
  );
}
