import { DEFAULT_MAP_RULE, mapCounts, type MapDraft, type MapRule, type SetTeam } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { Button, NumberInput, Section, Segmented, Select } from '../../components/ui';
import { useI18n } from '../../i18n';
import { sectionAnchor, useEditor } from '../context';
import { setCountOf, syncMapDraft } from '../model';

const DEFAULT_VETO: MapRule = { type: 'veto', first: 'opponent', bans: 2, pick: 'picker' };

/** How sets whose killer has several maps settle on one: when, and per set by whom. */
export function MapDraftSection() {
  const { t } = useI18n();
  const { state, ruleset, updateRuleset } = useEditor();
  const setCount = setCountOf(state);
  const { max } = mapCounts(ruleset);
  const draft = syncMapDraft(state.ruleset.mapDraft, setCount);

  const update = (f: (d: MapDraft) => MapDraft) => updateRuleset((r) => ({ ...r, mapDraft: f(syncMapDraft(r.mapDraft, setCount)) }));
  const setRule = (i: number, rule: MapRule) => update((d) => ({ ...d, sets: d.sets.map((x, k) => (k === i ? rule : x)) }));

  return (
    <Section
      id={sectionAnchor('maps')}
      title={t('editor.sec.maps')}
      description={<>{t('editor.mapDraft.desc')} <GuideLink to="pool-map-draft">{t('guide.link.mapDraft')}</GuideLink></>}
    >
      {max < 2 ? (
        <p className="text-sm text-muted">{t('editor.mapDraft.unused')}</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium text-muted">{t('editor.mapDraft.timing')}</span>
              <Segmented<MapDraft['timing']>
                className="self-start"
                label={t('editor.mapDraft.timing')}
                value={draft.timing}
                onChange={(timing) => update((d) => ({ ...d, timing }))}
                options={[
                  { value: 'afterPick', label: t('editor.mapDraft.afterPick') },
                  { value: 'afterKillers', label: t('editor.mapDraft.afterKillers') },
                ]}
              />
            </div>
            {setCount > 1 && (
              <Button size="sm" variant="ghost" onClick={() => update((d) => ({ ...d, sets: d.sets.map(() => ({ ...(d.sets[0] ?? DEFAULT_MAP_RULE) })) }))}>
                {t('editor.sets.applyFirst')}
              </Button>
            )}
          </div>
          <ol className="grid gap-1.5">
            {draft.sets.map((rule, i) => (
              <li key={i} className="rounded-md border border-border bg-bg/40 px-2.5 py-2">
                <div className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[4.5rem_minmax(0,18rem)_1fr]">
                  <label htmlFor={`map-rule-${i}`} className="text-sm font-semibold">
                    {t('editor.where.set', { n: i + 1 })}
                  </label>
                  <Select
                    id={`map-rule-${i}`}
                    value={rule.type}
                    onChange={(e) => {
                      const type = e.target.value as MapRule['type'];
                      setRule(i, type === 'veto' ? DEFAULT_VETO : { type });
                    }}
                  >
                    <option value="picker">{t('editor.mapRule.picker')}</option>
                    <option value="opponent">{t('editor.mapRule.opponent')}</option>
                    <option value="veto">{t('editor.mapRule.veto')}</option>
                  </Select>
                  {rule.type === 'veto' && (
                    <div className="flex flex-wrap items-end gap-2">
                      <TeamField label={t('editor.mapRule.first')} id={`map-first-${i}`} value={rule.first} onChange={(first) => setRule(i, { ...rule, first })} />
                      <label className="flex flex-col gap-0.5 text-xs text-muted">
                        {t('editor.mapRule.bans')}
                        <NumberInput
                          id={`map-bans-${i}`}
                          className="w-20"
                          value={rule.bans}
                          min={1}
                          // More bans than the largest map list allows would never happen.
                          max={Math.max(rule.bans, max - 1)}
                          onValue={(bans) => setRule(i, { ...rule, bans })}
                        />
                      </label>
                      <TeamField label={t('editor.mapRule.pick')} id={`map-pick-${i}`} value={rule.pick} onChange={(pick) => setRule(i, { ...rule, pick })} />
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted">{t('editor.mapDraft.note')}</p>
        </>
      )}
    </Section>
  );
}

function TeamField({ label, id, value, onChange }: { label: string; id: string; value: SetTeam; onChange: (v: SetTeam) => void }) {
  const { t } = useI18n();
  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-0.5 text-xs text-muted">
      {label}
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value as SetTeam)}>
        <option value="picker">{t('editor.actor.picker')}</option>
        <option value="opponent">{t('editor.actor.opponent')}</option>
      </Select>
    </label>
  );
}
