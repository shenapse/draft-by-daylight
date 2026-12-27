// The latest action, always at the end of the action bar: whoever looked away sees what happened last.
import { useMemo } from 'react';
import { useT } from '../i18n';
import { buildAnnouncements, lastActionIndex } from './announce';
import { useRecentChange } from './AnnounceProvider';
import { useRoomModel } from './context';
import { killerName } from './describe';
import { Portrait, TeamBadge } from './ui';

export function LastAction({ testId = 'last-action' }: { testId?: string }) {
  const t = useT();
  const m = useRoomModel();
  const recent = useRecentChange();
  const { d } = m;
  const { history } = m.view;
  const index = useMemo(() => lastActionIndex(history), [history]);
  const last = useMemo(
    () => (index < 0 ? undefined : buildAnnouncements(d, [history[index]!], { myTeam: null, isCaptain: false, isStaff: false })[0]),
    [d, history, index],
  );
  const base = 'ml-auto inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 text-xs';
  if (!last)
    return (
      <span className={`${base} text-faint`} data-testid={testId}>
        {t('room.lastAction.none')}
      </span>
    );
  // Sentences are too long here: what kind of action it was, then.
  const name = last.map ? last.text : last.killer ? killerName(d, last.killer) : last.tag;
  const tone = last.tone === 'ban' || last.mark === '✕' ? 'text-ban' : last.tone === 'pick' || last.mark === '✓' ? 'text-pick-text' : last.tone === 'warn' ? 'text-warn' : 'text-muted';
  return (
    <button
      // A new action is a new chip: it flashes again.
      key={index}
      type="button"
      onClick={() => m.setPanel('history')}
      title={last.speech}
      aria-label={t('room.lastAction.label', { what: last.speech })}
      className={`${base} cursor-pointer hover:border-border-strong hover:bg-surface-3 ${recent && index >= recent.fromHistory ? 'pb-chip-flash' : ''}`}
      data-testid={testId}
    >
      <span className="shrink-0 text-muted">{t('room.lastAction')}</span>
      {last.team && <TeamBadge slot={last.team} />}
      <span aria-hidden className={`shrink-0 font-black ${tone}`}>
        {last.mark}
      </span>
      {last.killer && <Portrait roster={m.roster} slug={last.killer} lang={d.lang} className={`size-6 ${last.mark === '✕' ? 'grayscale' : ''}`} />}
      <span className="truncate font-semibold text-fg">{name}</span>
    </button>
  );
}
