import type { ReactNode } from 'react';
import { actingTeams, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { serverTime, useRoomModel } from './context';
import { describePending, sideText, teamName } from './describe';
import { fmtClock, TeamName, useNow } from './ui';

/** Current phase, acting team, the action required and the timer. */
export function TopBar() {
  const t = useT();
  const m = useRoomModel();
  const { view, d } = m;
  const p = view.draft?.pending ?? null;
  const acting = actingTeams(p);

  let body: ReactNode;
  if (view.status === 'complete')
    body = <span className="font-semibold">{view.finalize.requires === 'staff' ? t('room.top.completeStaff') : sideText(d, 'room.top.completeCaptains')}</span>;
  else if (view.status === 'finalized') body = <span className="font-semibold text-pick">✓ {t('room.top.finalized')}</span>;
  else if (view.status === 'abandoned') body = <span className="font-semibold text-ban">✕ {t('room.top.abandoned')}</span>;
  else if (p) {
    const txt = describePending(d, p);
    body = (
      <>
        <span className="hidden max-w-[12rem] truncate text-xs text-muted sm:inline">{txt.phase}</span>
        <span className="inline-flex min-w-0 items-center gap-2">
          {p.type === 'rights' || p.type === 'confirmToss' ? (
            <span className="font-semibold">{sideText(d, 'room.bothTeams')}</span>
          ) : (
            <TeamName slot={p.team} names={m.teamNames} />
          )}
          <span
            className={`truncate font-semibold ${txt.tone === 'ban' ? 'text-ban' : txt.tone === 'pick' ? 'text-pick' : ''}`}
          >
            {txt.tone === 'ban' ? '✕ ' : txt.tone === 'pick' ? '✓ ' : ''}
            {txt.action}
          </span>
        </span>
        {m.actorTeam && m.actorTeam === m.myTeam && (
          <span className="animate-pulse rounded bg-accent px-1.5 py-0.5 text-xs font-bold text-white">{t('room.yourTurn')}</span>
        )}
        {!m.isCaptain && m.myTeam && acting.includes(m.myTeam) && !m.isStaff && (
          <span className="rounded bg-surface-3 px-1.5 py-0.5 text-xs">{t('room.yourTeamsTurn')}</span>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface-2 px-3 py-1.5 text-sm">
      {body}
      <div className="ml-auto flex items-center gap-2">
        {view.paused && (
          <span className="rounded border border-warn/60 px-1.5 py-0.5 text-xs font-semibold text-warn">⏸ {t('room.pausedByStaff')}</span>
        )}
        {view.status === 'drafting' && <Timer acting={acting} />}
      </div>
    </div>
  );
}

function Timer({ acting }: { acting: TeamSlot[] }) {
  const t = useT();
  const m = useRoomModel();
  const now = useNow(200);
  const tm = m.view.timer;
  const waitingFor = acting.map((s) => teamName(m.d, s)).join(' / ');
  if (tm.durationMs === null && !tm.expired) return null;
  let remaining: number;
  if (tm.paused) remaining = tm.pausedRemainingMs ?? 0;
  else if (tm.deadline !== null) remaining = tm.deadline - serverTime(m, now);
  else remaining = 0;
  const expired = tm.expired || (!tm.paused && tm.deadline !== null && remaining <= 0);
  if (expired)
    return (
      <span role="status" className="rounded bg-ban/20 px-2 py-0.5 text-xs font-semibold text-ban">
        ⏱ {t('room.timeUp', { team: waitingFor })}
      </span>
    );
  const warn = remaining <= 10_000;
  return (
    <span className="inline-flex items-center gap-2">
      {tm.paused && (
        <span className="text-xs text-warn">
          {tm.pausedReason === 'captainDisconnected' ? sideText(m.d, 'room.timerPausedCaptain') : t('room.timerPaused')}
        </span>
      )}
      <span
        role="timer"
        aria-label={t('room.timer')}
        className={`rounded px-2 py-0.5 font-mono text-lg leading-tight font-bold tabular-nums ${
          tm.paused ? 'bg-surface-3 text-muted' : warn ? 'animate-pulse bg-ban text-white' : 'bg-surface-3'
        }`}
      >
        {fmtClock(remaining)}
      </span>
    </span>
  );
}
