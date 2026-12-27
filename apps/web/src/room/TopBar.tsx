import type { ReactNode } from 'react';
import { actingTeams, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { serverTime, useRoomModel } from './context';
import { describePending, sideText, teamName } from './describe';
import { useDraftStepProgress } from './Sequence';
import { fmtClock, TeamName, useNow } from './ui';

/** Announcements appear right below the bar (ActionAnnouncer). */
export const TOP_BAR_ID = 'pb-top-bar';

/** Current phase, acting team, the action required and the timer. */
export function TopBar() {
  const t = useT();
  const m = useRoomModel();
  const { view, d } = m;
  const p = view.draft?.pending ?? null;
  const acting = actingTeams(p);
  const progress = useDraftStepProgress();

  const isMyTurn = !!m.actorTeam && (m.actorTeam === m.myTeam || m.isStaff);
  const isMyTeamsTurn = !m.isCaptain && !m.isStaff && !!m.myTeam && acting.includes(m.myTeam);

  // Team-colored left rail + subtle gradient tint so viewers immediately feel whose turn it is.
  let barTone = 'bg-surface-2';
  if (view.status === 'drafting' && p) {
    if (acting.length === 1 && acting[0] === 'team1') {
      barTone = 'border-l-4 border-l-team1 bg-gradient-to-r from-team1/18 via-surface-2 to-surface-2';
    } else if (acting.length === 1 && acting[0] === 'team2') {
      barTone = 'border-l-4 border-l-team2 bg-gradient-to-r from-team2/18 via-surface-2 to-surface-2';
    } else {
      barTone = 'border-l-4 border-l-accent bg-gradient-to-r from-accent/18 via-surface-2 to-surface-2';
    }
  } else if (view.status === 'finalized') {
    barTone = 'border-l-4 border-l-pick bg-surface-2';
  } else if (view.status === 'abandoned') {
    barTone = 'border-l-4 border-l-ban bg-surface-2';
  } else if (view.status === 'complete') {
    barTone = 'border-l-4 border-l-accent bg-surface-2';
  }

  // Phones and tablets scroll to the pool: the bar stays on top, on one row while the clock runs.
  // A pause has more to say and may wrap.
  const oneRow = view.status === 'drafting' && !view.paused && !view.timer.paused;

  let body: ReactNode;
  if (view.status === 'complete')
    body = <span className="font-semibold">{view.finalize.requires === 'staff' ? t('room.top.completeStaff') : sideText(d, 'room.top.completeCaptains')}</span>;
  else if (view.status === 'finalized') body = <span className="font-semibold text-pick">✓ {t('room.top.finalized')}</span>;
  else if (view.status === 'abandoned') body = <span className="font-semibold text-ban">✕ {t('room.top.abandoned')}</span>;
  else if (p) {
    const txt = describePending(d, p);
    const turnBadgeTone =
      txt.tone === 'ban' ? 'bg-ban-strong text-white' : txt.tone === 'pick' ? 'bg-pick text-black' : 'bg-accent text-white';
    body = (
      <>
        {isMyTurn ? (
          <span className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-xs font-extrabold ${turnBadgeTone}`} data-testid="top-your-turn">
            <span aria-hidden>▶</span>
            {t('room.yourTurn')}
          </span>
        ) : isMyTeamsTurn ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border-strong bg-surface-3 px-2 py-0.5 text-xs font-semibold text-fg">
            {t('room.yourTeamsTurn')}
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-surface-3/70 px-2 py-0.5 text-xs font-medium text-muted">
            <span aria-hidden>⏳</span>
            <span className={oneRow ? 'max-sm:sr-only' : ''}>{t('room.waitingBadge')}</span>
          </span>
        )}
        <span className="hidden max-w-[12rem] truncate text-xs text-muted sm:inline">{txt.phase}</span>
        <span className="inline-flex min-w-0 items-center gap-2">
          {p.type === 'rights' || p.type === 'confirmToss' ? (
            <span className="font-semibold">{sideText(d, 'room.bothTeams')}</span>
          ) : (
            // One row on a phone: the action counts most. On the viewer's own turn the badge alone
            // names the team; otherwise the name gives way first.
            <TeamName
              slot={p.team}
              names={m.teamNames}
              className={oneRow ? (isMyTurn ? 'max-sm:[&>span:last-child]:sr-only' : 'max-sm:min-w-10') : ''}
            />
          )}
          <span
            className={`truncate font-semibold ${oneRow ? 'max-sm:max-w-40 max-sm:shrink-0' : ''} ${txt.tone === 'ban' ? 'text-ban' : txt.tone === 'pick' ? 'text-pick-text' : ''}`}
          >
            {txt.tone === 'ban' ? '✕ ' : txt.tone === 'pick' ? '✓ ' : ''}
            {txt.action}
          </span>
        </span>
      </>
    );
  }

  return (
    <div
      className={`relative flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-1.5 text-sm transition-colors max-lg:sticky max-lg:top-[calc(var(--pb-top-offset,0px)+var(--pb-conn-height,0px))] max-lg:z-30 max-lg:bg-surface-2 ${
        oneRow ? 'max-lg:flex-nowrap max-sm:gap-x-2 max-sm:px-2' : ''
      } ${barTone}`}
      id={TOP_BAR_ID}
      data-testid="top-bar"
      data-turn-team={acting.length === 1 ? acting[0] : acting.length > 1 ? 'both' : 'none'}
    >
      {body}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {progress && (
          <span className="hidden rounded border border-border bg-surface/70 px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted sm:inline-flex">
            {t('room.stepProgress', { current: progress.current, total: progress.total })}
          </span>
        )}
        {view.paused && (
          <span className="rounded border border-warn/60 px-1.5 py-0.5 text-xs font-semibold text-warn">⏸ {t('room.pausedByStaff')}</span>
        )}
        {view.status === 'drafting' && <Timer acting={acting} />}
      </div>
      {view.status === 'drafting' && <TimerBar />}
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
      <span role="status" className="rounded bg-ban/20 px-2 py-0.5 text-xs font-semibold text-ban max-sm:max-w-[9rem] max-sm:truncate">
        ⏱ {t('room.timeUp', { team: waitingFor })}
      </span>
    );
  const warn = remaining <= 10_000;
  const low = !warn && tm.durationMs !== null && remaining <= tm.durationMs / 3;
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
        className={`rounded-md px-2.5 py-0.5 font-mono text-2xl leading-tight font-bold tabular-nums max-sm:px-1.5 max-sm:text-lg ${
          tm.paused ? 'bg-surface-3 text-muted' : warn ? 'animate-pulse bg-ban-strong text-white' : low ? 'bg-warn/20 text-warn' : 'bg-surface-3'
        }`}
      >
        {fmtClock(remaining)}
      </span>
    </span>
  );
}

/**
 * The time left as a bar draining along the bottom edge of the turn banner: read without looking at
 * the clock. Amber in the last third, red in the last 10 seconds. Decorative; the clock is the timer.
 */
function TimerBar() {
  const m = useRoomModel();
  const now = useNow(200);
  const tm = m.view.timer;
  if (tm.durationMs === null || tm.durationMs <= 0) return null;
  let remaining: number;
  if (tm.paused) remaining = tm.pausedRemainingMs ?? 0;
  else if (tm.deadline !== null) remaining = tm.deadline - serverTime(m, now);
  else remaining = 0;
  const expired = tm.expired || (!tm.paused && tm.deadline !== null && remaining <= 0);
  const frac = expired ? 1 : Math.max(0, Math.min(1, remaining / tm.durationMs));
  const tone = expired || remaining <= 10_000 ? 'bg-ban' : remaining <= tm.durationMs / 3 ? 'bg-warn' : 'bg-fg/70';
  return (
    <span aria-hidden data-testid="timer-bar" className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-surface-3/60">
      <span
        className={`block h-full origin-left transition-[transform,background-color] duration-200 ease-linear ${tone} ${tm.paused ? 'opacity-40' : ''} ${expired ? 'animate-pulse' : ''}`}
        style={{ transform: `scaleX(${frac})` }}
      />
    </span>
  );
}
