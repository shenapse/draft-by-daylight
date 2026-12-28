// Turns room changes into sound alerts (when the viewer has them on). Nothing plays for the
// state found on load: only for changes seen while the room is open.
import { useEffect, useRef } from 'react';
import { actingTeams } from '@pb/core';
import { serverTime, useRoomModel } from './context';
import { play, TURN_DELAY_MS, useAudioUnlock } from './sounds';

const WARN_MS = 10_000;

export function useRoomSounds(): void {
  useAudioUnlock();
  const m = useRoomModel();
  const { view } = m;
  const draft = view.draft;
  const p = draft?.pending ?? null;
  const acting = actingTeams(p);
  /** The viewer can act now, or (as a team member) their team is to act. */
  const mine = view.status === 'drafting' && (!!m.actorTeam || (!!m.myTeam && !m.isStaff && acting.includes(m.myTeam)));
  const turnKey = mine ? m.pKey : null;
  const entries = draft?.history ?? [];
  const tosses = entries.filter((e) => e.type === 'toss').length;
  const actions = entries.length - tosses;
  const done = view.status === 'complete' || view.status === 'finalized';

  const prev = useRef<{ turnKey: string | null; actions: number; tosses: number; done: boolean } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = { turnKey, actions, tosses, done };
    if (!before) return;
    // One cue per change, most important first; a new turn follows the action that caused it.
    if (done && !before.done) {
      play('done');
      return;
    }
    if (tosses > before.tosses) play('toss');
    else if (actions > before.actions) play('commit');
    if (turnKey && turnKey !== before.turnKey) {
      const id = setTimeout(() => play('turn'), actions > before.actions || tosses > before.tosses ? TURN_DELAY_MS : 0);
      return () => clearTimeout(id);
    }
  }, [turnKey, actions, tosses, done]);

  // Timer warnings for the viewer's own turn: once at 10 seconds left, once at zero.
  const tm = view.timer;
  const running = mine && tm.deadline !== null && !tm.paused && !tm.expired;
  const deadline = tm.deadline;
  const offset = m.clockOffset;
  useEffect(() => {
    if (!running || deadline === null) return;
    const left = () => deadline - serverTime({ clockOffset: offset }, Date.now());
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (left() > WARN_MS) timers.push(setTimeout(() => play('warn'), left() - WARN_MS));
    if (left() > 0) timers.push(setTimeout(() => play('timeUp'), left()));
    return () => timers.forEach(clearTimeout);
  }, [running, deadline, offset]);
}
