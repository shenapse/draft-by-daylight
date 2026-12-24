import { useState } from 'react';
import { DEFAULT_MAP_RULE, killersByMapCount, localName, mapRuleOf, mapTiming, needsMapDraft, sortByLocalName, type MapDraft, type MapRule, type SetTeam } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { Button, Dialog, Notice, NumberInput, Portrait, Section, Segmented, Select } from '../../components/ui';
import { useI18n } from '../../i18n';
import { rosterIndex } from '../../lib/roster';
import { sectionAnchor, useEditor } from '../context';
import { mapRulesIssue, withMapRules } from '../model';

/** A new veto over `count` maps: two bans, or the one two maps allow. */
const defaultVeto = (count: number): MapRule => ({ type: 'veto', first: 'opponent', bans: Math.min(2, count - 1), pick: 'picker' });

/** How sets settle on one of their killer's maps: when, and by which rule for each number of maps. */
export function MapDraftSection() {
  const { t } = useI18n();
  const { state, ruleset, updateRuleset } = useEditor();
  const groups = killersByMapCount(ruleset);
  const drafted = needsMapDraft(ruleset);
  const timing = mapTiming(ruleset);
  // Rules still to be converted keep their form here, so that the notice stays until they are looked at.
  const setTiming = (next: MapDraft['timing']) => updateRuleset((r) => ({ ...r, mapDraft: { ...(r.mapDraft ?? { byCount: {} }), timing: next } }));

  return (
    <Section
      id={sectionAnchor('maps')}
      title={t('editor.sec.maps')}
      description={<>{t('editor.mapDraft.desc')} <GuideLink to="pool-map-draft">{t('guide.link.mapDraft')}</GuideLink></>}
    >
      {mapRulesIssue(state.ruleset) && (
        <Notice tone="warn" className="mb-3">
          <p>{t('editor.issue.map_rules_per_set')}</p>
          <Button size="sm" className="mt-1.5" onClick={() => updateRuleset((r) => withMapRules(r))}>
            {t('editor.mapDraft.keepConverted')}
          </Button>
        </Notice>
      )}
      {drafted ? (
        <div className="mb-3 flex min-w-0 flex-col gap-1">
          <span className="text-xs font-medium text-muted">{t('editor.mapDraft.timing')}</span>
          <Segmented<MapDraft['timing']>
            className="self-start"
            label={t('editor.mapDraft.timing')}
            value={timing}
            onChange={setTiming}
            options={[
              { value: 'afterPick', label: t('editor.mapDraft.afterPick') },
              { value: 'afterKillers', label: t('editor.mapDraft.afterKillers') },
            ]}
          />
        </div>
      ) : (
        <p className="mb-3 text-sm text-muted">{t('editor.mapDraft.unused')}</p>
      )}
      <ol className="grid gap-1.5">
        {groups.map(({ count, killers }) => (
          <li key={count} data-testid={`map-count-${count}`} className="rounded-md border border-border bg-bg/40 px-2.5 py-2">
            <div className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[10rem_minmax(0,18rem)_1fr]">
              <div className="flex flex-wrap items-center gap-x-2">
                {count > 1 ? (
                  <label htmlFor={`map-rule-${count}`} className="text-sm font-semibold">
                    {t('editor.mapDraft.count', { n: count })}
                  </label>
                ) : (
                  <span className="text-sm font-semibold">{t('editor.mapDraft.count', { n: count })}</span>
                )}
                <KillersWith count={count} killers={killers} />
              </div>
              {count > 1 ? (
                <RuleFields count={count} rule={mapRuleOf(ruleset, 0, count)} onChange={(rule) => updateRuleset((r) => withMapRules(r, { [count]: rule }))} />
              ) : (
                <span className="text-sm text-muted">{t(count === 0 ? 'editor.mapDraft.none' : 'editor.mapDraft.auto')}</span>
              )}
            </div>
          </li>
        ))}
      </ol>
      {drafted && <p className="mt-2 text-xs text-muted">{t('editor.mapDraft.note')}</p>}
    </Section>
  );
}

function RuleFields({ count, rule, onChange }: { count: number; rule: MapRule; onChange: (r: MapRule) => void }) {
  const { t } = useI18n();
  return (
    <>
      <Select
        id={`map-rule-${count}`}
        value={rule.type}
        onChange={(e) => {
          const type = e.target.value as MapRule['type'];
          onChange(type === 'veto' ? defaultVeto(count) : { ...DEFAULT_MAP_RULE, type });
        }}
      >
        <option value="picker">{t('editor.mapRule.picker')}</option>
        <option value="opponent">{t('editor.mapRule.opponent')}</option>
        <option value="veto">{t('editor.mapRule.veto')}</option>
      </Select>
      {rule.type === 'veto' && (
        <div className="flex flex-wrap items-end gap-2">
          <TeamField label={t('editor.mapRule.first')} id={`map-first-${count}`} value={rule.first} onChange={(first) => onChange({ ...rule, first })} />
          <label className="flex flex-col gap-0.5 text-xs text-muted">
            {t('editor.mapRule.bans')}
            <NumberInput
              id={`map-bans-${count}`}
              className="w-20"
              value={rule.bans}
              min={1}
              max={count - 1}
              invalid={rule.bans > count - 1}
              onValue={(bans) => onChange({ ...rule, bans })}
            />
          </label>
          {rule.bans < count - 1 ? (
            <TeamField label={t('editor.mapRule.pick')} id={`map-pick-${count}`} value={rule.pick} onChange={(pick) => onChange({ ...rule, pick })} />
          ) : (
            <span className="py-2 text-xs text-muted">{t('editor.mapRule.lastLeft')}</span>
          )}
        </div>
      )}
    </>
  );
}

/** How many killers have that many maps; opens the list of them. */
function KillersWith({ count, killers }: { count: number; killers: readonly string[] }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const list = open ? sortByLocalName(killers.map((k) => rosterIndex.killer(k) ?? { id: k, name: k, aliases: [], portrait: null }), lang) : [];
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('editor.mapDraft.showKillers', { n: killers.length, maps: count })}
        onClick={() => setOpen(true)}
        className="rounded py-1 text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-fg"
      >
        {t('editor.mapDraft.killers', { n: killers.length })}
      </button>
      <Dialog
        open={open}
        title={t('editor.mapDraft.killersTitle', { n: killers.length, maps: count })}
        onClose={() => setOpen(false)}
        footer={<Button onClick={() => setOpen(false)}>{t('btn.close')}</Button>}
      >
        <ul className="grid max-h-[50dvh] gap-1.5 overflow-y-auto sm:grid-cols-2">
          {list.map((k) => (
            <li key={k.id} className="flex min-w-0 items-center gap-2">
              <Portrait src={k.icon ?? k.portrait} name={k.name} className="size-7" />
              <span className="truncate">{localName(k, lang)}</span>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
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
