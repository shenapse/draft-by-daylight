// Which announcement card is on screen and which ones wait. Pure state; AnnounceProvider runs the clock.
import type { TeamSlot } from '@pb/core';
import { collapseAnnouncements, type Announcement } from './announce';

export const ANNOUNCE_MS = {
  /** Another team's action. */
  normal: 3500,
  /** With more lines to read. */
  detailed: 5000,
  /** The viewer's own action. */
  compact: 1800,
  /** A hidden request was submitted. */
  notice: 2000,
  /** The viewer's turn, without an action. */
  turn: 2300,
  /** Added when the viewer's turn joins a card. */
  turnExtra: 1500,
  /** At least this long when others wait. */
  min: 1500,
} as const;

export interface TurnNotice {
  tone: 'ban' | 'pick' | 'neutral';
  team: TeamSlot;
  text: string;
}

export interface AnnounceCard {
  id: number;
  /** Null: the card only says that it is the viewer's turn. */
  a: Announcement | null;
  turn: TurnNotice | null;
}

export interface AnnounceQueue {
  card: AnnounceCard | null;
  waiting: AnnounceCard[];
  /** The tab is in the background: nothing new is shown until it is back. */
  hidden: boolean;
  /** A window that asks for a decision is open: no card over it, and what happens meanwhile is left out. */
  covered: boolean;
  nextId: number;
}

export type QueueAction =
  | { type: 'push'; items: readonly Announcement[] }
  /** It is the viewer's turn: joins the newest card. `alone`: worth a card of its own when there is none. */
  | { type: 'turn'; turn: TurnNotice; alone: boolean }
  | { type: 'turnOver' }
  /** The card timed out or was dismissed. */
  | { type: 'next'; id: number }
  | { type: 'hidden'; hidden: boolean }
  | { type: 'covered'; covered: boolean }
  | { type: 'reset' };

export const EMPTY_QUEUE: AnnounceQueue = { card: null, waiting: [], hidden: false, covered: false, nextId: 1 };

export function cardMs({ a, turn }: AnnounceCard): number {
  if (!a) return ANNOUNCE_MS.turn;
  const base = a.notice
    ? ANNOUNCE_MS.notice
    : a.subs.length || a.rights || a.skipped
      ? ANNOUNCE_MS.detailed
      : a.compact
        ? ANNOUNCE_MS.compact
        : ANNOUNCE_MS.normal;
  return base + (turn ? ANNOUNCE_MS.turnExtra : 0);
}

const advance = (s: AnnounceQueue): AnnounceQueue => ({ ...s, card: s.waiting[0] ?? null, waiting: s.waiting.slice(1) });

export function announceReducer(s: AnnounceQueue, x: QueueAction): AnnounceQueue {
  switch (x.type) {
    case 'push': {
      if (!x.items.length || s.covered) return s;
      const added = x.items.map((a, i) => ({ id: s.nextId + i, a, turn: null }));
      const next = { ...s, waiting: [...s.waiting, ...added], nextId: s.nextId + added.length };
      return s.card || s.hidden ? next : advance(next);
    }
    case 'turn': {
      if (s.covered) return s;
      const last = s.waiting.at(-1);
      if (last) return { ...s, waiting: [...s.waiting.slice(0, -1), { ...last, turn: x.turn }] };
      if (s.card) return { ...s, card: { ...s.card, turn: x.turn } };
      return x.alone ? { ...s, card: { id: s.nextId, a: null, turn: x.turn }, nextId: s.nextId + 1 } : s;
    }
    case 'turnOver': {
      const next = { ...s, waiting: s.waiting.map((c) => (c.turn ? { ...c, turn: null } : c)) };
      if (!s.card?.turn) return next;
      return s.card.a ? { ...next, card: { ...s.card, turn: null } } : s.hidden ? { ...next, card: null } : advance(next);
    }
    case 'next':
      return s.card?.id === x.id ? advance(s) : s;
    case 'hidden': {
      if (x.hidden === s.hidden) return s;
      const next = { ...s, hidden: x.hidden };
      if (x.hidden || !s.waiting.length) return next;
      // Back again: only the newest, in place of a card from before.
      const kept = collapseAnnouncements(s.waiting.flatMap((c) => (c.a ? [c.a] : [])));
      const cards = s.waiting.slice(-kept.length).map((c, i) => ({ ...c, a: kept[i]! }));
      return advance({ ...next, waiting: cards });
    }
    case 'covered':
      return x.covered ? { ...s, covered: true, card: null, waiting: [] } : { ...s, covered: false };
    case 'reset':
      return { ...s, card: null, waiting: [] };
  }
}
