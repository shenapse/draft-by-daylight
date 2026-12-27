// Watches the room history and announces what changed: feeds the card queue (ActionAnnouncer.tsx) and
// tells the board what is new. Nothing is announced for the state found on load.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { PendingItem } from '@pb/core';
import { buildAnnouncements, collapseAnnouncements, recentChange, submissionNotices, type RecentChange } from './announce';
import { ANNOUNCE_MS, announceReducer, cardMs, EMPTY_QUEUE, type AnnounceCard } from './announceQueue';
import { useRoomModel } from './context';
import { describePending, teamName } from './describe';
import { TURN_DELAY_MS } from './sounds';

/** How long the board points out the latest change, unless another one comes first. */
const RECENT_MS = 6000;

interface AnnounceModel {
  card: AnnounceCard | null;
  dismiss: () => void;
  /** Keep the card while the pointer is on it. */
  hold: (on: boolean) => void;
}

const CardCtx = createContext<AnnounceModel | null>(null);
const RecentCtx = createContext<RecentChange | null>(null);
const CoverCtx = createContext<((on: boolean) => void) | null>(null);

/** Inside RoomProvider, around lobby and draft, so what happens as the draft starts is seen as new. */
export function AnnounceProvider({ children }: { children: ReactNode }) {
  const m = useRoomModel();
  const { view } = m;
  const roomId = view.roomId;
  const length = view.history.length;

  // Settled while rendering, so new steps are marked from the first frame on.
  const [seen, setSeen] = useState<{ roomId: string; length: number; recent: RecentChange | null }>({ roomId, length, recent: null });
  if (seen.roomId !== roomId || seen.length !== length) {
    const grown = seen.roomId === roomId && length > seen.length;
    setSeen({ roomId, length, recent: grown ? recentChange(view.history, seen.length, view.draft?.history.length ?? 0) : null });
  }
  const { recent } = seen;
  useEffect(() => {
    if (!recent) return;
    const id = setTimeout(() => setSeen((s) => (s.recent === recent ? { ...s, recent: null } : s)), RECENT_MS);
    return () => clearTimeout(id);
  }, [recent]);

  const [queue, dispatch] = useReducer(announceReducer, EMPTY_QUEUE);
  // Counted: one window can open on top of another.
  const covers = useRef(0);
  const cover = useCallback((on: boolean) => {
    covers.current += on ? 1 : -1;
    dispatch({ type: 'covered', covered: covers.current > 0 });
  }, []);
  const pending = view.draft?.pending ?? null;
  // Coin tosses have their own card (TossReveal).
  const turnKey = m.actorTeam && pending && pending.type !== 'confirmToss' ? `${m.pKey}:${m.actorTeam}` : null;

  const prev = useRef<{ roomId: string; length: number; pending: PendingItem | null; turnKey: string | null } | null>(null);
  const turnTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const before = prev.current;
    prev.current = { roomId, length, pending, turnKey };
    if (!before) return;
    if (before.roomId !== roomId || length < before.length) {
      clearTimeout(turnTimer.current);
      dispatch({ type: 'reset' });
      return;
    }
    const items = [
      ...collapseAnnouncements(buildAnnouncements(m.d, view.history.slice(before.length), m)),
      ...submissionNotices(m.d, before.pending, pending, m),
    ];
    dispatch({ type: 'push', items });
    if (turnKey === before.turnKey) return;
    clearTimeout(turnTimer.current);
    if (before.turnKey) dispatch({ type: 'turnOver' });
    if (!turnKey || !pending || !m.actorTeam) return;
    const { action, tone } = describePending(m.d, pending);
    const team = m.actorTeam;
    const text = m.onBehalfOf ? m.d.t('room.announce.turnFor', { team: teamName(m.d, team), action }) : m.d.t('room.announce.turn', { action });
    // Choices and maps open a window of their own (ActionBar): no card just for them.
    const alone = pending.type === 'select';
    // First what happened, then the turn it led to, together with its sound.
    const delay = view.history.slice(before.length).some((h) => h.type === 'draft') || items.length ? TURN_DELAY_MS : 0;
    turnTimer.current = setTimeout(() => dispatch({ type: 'turn', turn: { tone, team, text }, alone }), delay);
  }, [m, view, roomId, length, pending, turnKey]);
  useEffect(() => () => clearTimeout(turnTimer.current), []);

  useEffect(() => {
    const sync = () => dispatch({ type: 'hidden', hidden: document.hidden });
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  // The clock of the card on screen: stands still while held or in a background tab.
  const { card, hidden } = queue;
  const cardId = card?.id;
  const [heldId, setHeldId] = useState<number | null>(null);
  const paused = hidden || (cardId !== undefined && heldId === cardId);
  const ms = card ? (queue.waiting.length ? Math.min(ANNOUNCE_MS.min, cardMs(card)) : cardMs(card)) : 0;
  const spent = useRef({ id: 0, ms: 0 });
  useEffect(() => {
    if (cardId === undefined || paused) return;
    if (spent.current.id !== cardId) spent.current = { id: cardId, ms: 0 };
    const clock = spent.current;
    const from = performance.now();
    const id = setTimeout(() => dispatch({ type: 'next', id: cardId }), Math.max(0, ms - clock.ms));
    return () => {
      clearTimeout(id);
      clock.ms += performance.now() - from;
    };
  }, [cardId, ms, paused]);

  const dismiss = useCallback(() => {
    if (cardId !== undefined) dispatch({ type: 'next', id: cardId });
  }, [cardId]);
  const hold = useCallback((on: boolean) => setHeldId(on ? (cardId ?? null) : null), [cardId]);
  const model = useMemo(() => ({ card, dismiss, hold }), [card, dismiss, hold]);
  return (
    <CoverCtx.Provider value={cover}>
      <CardCtx.Provider value={model}>
        <RecentCtx.Provider value={recent}>{children}</RecentCtx.Provider>
      </CardCtx.Provider>
    </CoverCtx.Provider>
  );
}

export function useAnnouncement(): AnnounceModel {
  const c = useContext(CardCtx);
  if (!c) throw new Error('AnnounceProvider missing');
  return c;
}

/**
 * While `active` (a window that asks for a decision is open) no card is shown. Does nothing outside
 * a room. A layout effect: not even one frame of a card over the window.
 */
export function useAnnounceCover(active: boolean): void {
  const cover = useContext(CoverCtx);
  useLayoutEffect(() => {
    if (!active || !cover) return;
    cover(true);
    return () => cover(false);
  }, [active, cover]);
}

/** What the latest history update changed; null once pointed out long enough, and on load. */
export const useRecentChange = (): RecentChange | null => useContext(RecentCtx);
