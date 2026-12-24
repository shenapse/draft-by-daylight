// The room settings and draft rules at a glance (the editor's review, a saved template's page).
import type { ReactNode } from 'react';
import { mapsOf, mapTiming, needsMapDraft, sideNamesOf, type RoomConfig, type Ruleset } from '@pb/core';
import { useI18n } from '../i18n';
import { shownTeamNames } from '../lib/sideNames';
import { totalSteps, type SeqMode } from './model';

export function RoomSummary({
  title,
  titleLabel,
  config: c,
  ruleset,
  seq,
  remaining,
}: {
  title: ReactNode;
  titleLabel: string;
  config: Omit<RoomConfig, 'title'>;
  ruleset: Ruleset;
  seq: SeqMode;
  /** Killers left at the end, when known. */
  remaining?: number;
}) {
  const { t } = useI18n();
  const source = sideNamesOf(c);
  const names = shownTeamNames(source === 'player' ? ['', ''] : [c.teamNames[0].trim(), c.teamNames[1].trim()], source, t);
  const steps = totalSteps(ruleset.blocks);
  return (
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
      <Item label={titleLabel}>{title}</Item>
      <Item label={t('editor.review.teams')}>
        <span className="text-team1">■</span> {names[0]} <span className="text-muted">vs</span> <span className="text-team2">■</span> {names[1]}
        {source !== 'fixed' && <span className="text-muted"> · {t(source === 'captain' ? 'editor.review.namesByCaptain' : 'editor.review.namesByPlayer')}</span>}
      </Item>
      <Item label={t('editor.room.mode')}>
        {t(c.mode === 'staffed' ? 'editor.room.staffed' : 'editor.room.selfService')} ·{' '}
        {t(c.mode === 'selfService' || c.startMode === 'auto' ? 'editor.room.startAuto' : 'editor.room.startStaff')} ·{' '}
        {t(c.joinMode === 'perTeam' ? 'editor.room.joinPerTeam' : 'editor.room.joinOpen')}
      </Item>
      <Item label={t('editor.review.draft')}>
        {t('editor.review.draftValue', {
          pool: ruleset.pool.length,
          sets: ruleset.setCount,
          steps,
          seq: t(seq === 'simple' ? 'editor.seq.simple' : 'editor.seq.custom'),
        })}
        {remaining !== undefined && <span className="text-muted"> · {t('editor.review.left', { n: remaining })}</span>}
      </Item>
      <Item label={t('editor.review.maps')}>
        {t('editor.review.mapsValue', { n: ruleset.pool.filter((k) => mapsOf(ruleset.killerMaps, k).length > 0).length })}
        {needsMapDraft(ruleset) && (
          <span className="text-muted">
            {' · '}
            {t(mapTiming(ruleset) === 'afterPick' ? 'editor.review.mapDraftNow' : 'editor.review.mapDraftLater')}
          </span>
        )}
      </Item>
      <Item label={t('editor.sec.timer')}>
        {ruleset.timer.defaultSec === null ? t('editor.timer.off') : t('editor.review.timerValue', { n: ruleset.timer.defaultSec })}
      </Item>
      <Item label={t('editor.room.teamSize')}>
        {c.maxTeamMembers == null ? t('editor.room.teamSizeOff') : t('editor.review.teamSizeValue', { n: c.maxTeamMembers })}
      </Item>
      <Item label={t('editor.room.grace')}>{t('editor.review.graceValue', { n: c.captainGraceSec })}</Item>
    </dl>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}
