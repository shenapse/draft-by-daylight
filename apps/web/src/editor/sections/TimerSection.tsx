import { LIMITS } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { NumberInput, Section, Segmented } from '../../components/ui';
import { useT } from '../../i18n';
import { sectionAnchor, useEditor } from '../context';

export function TimerSection() {
  const t = useT();
  const { state, updateRuleset } = useEditor();
  const sec = state.ruleset.timer.defaultSec;
  return (
    <Section id={sectionAnchor('timer')} title={t('editor.sec.timer')} description={<>{t('editor.timer.desc')} <GuideLink to="design-timer">{t('guide.link.timer')}</GuideLink></>}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<'off' | 'on'>
          label={t('editor.sec.timer')}
          value={sec === null ? 'off' : 'on'}
          onChange={(v) => updateRuleset((r) => ({ ...r, timer: { defaultSec: v === 'off' ? null : 30 } }))}
          options={[
            { value: 'off', label: t('editor.timer.off') },
            { value: 'on', label: t('editor.timer.on') },
          ]}
        />
        {sec !== null && (
          <label className="flex items-center gap-2 text-sm">
            <NumberInput
              aria-label={t('editor.timer.seconds')}
              className="w-24"
              value={sec}
              min={LIMITS.timerMinSec}
              max={LIMITS.timerMaxSec}
              onValue={(n) => updateRuleset((r) => ({ ...r, timer: { defaultSec: n } }))}
            />
            <span className="text-muted">{t('editor.unit.secPerAction')}</span>
          </label>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">{t('editor.timer.note')}</p>
    </Section>
  );
}
