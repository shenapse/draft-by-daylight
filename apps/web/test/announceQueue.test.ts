import { describe, expect, it } from 'vitest';
import type { Announcement } from '../src/room/announce';
import { ANNOUNCE_MS, announceReducer, cardMs, EMPTY_QUEUE, type AnnounceQueue, type QueueAction, type TurnNotice } from '../src/room/announceQueue';

const card = (text: string, over: Partial<Announcement> = {}): Announcement => ({ tone: 'ban', mark: '✕', tag: 'Ban', team: 'team1', text, subs: [], more: 0, skipped: 0, compact: false, speech: text, ...over });
const push = (...names: string[]): QueueAction => ({ type: 'push', items: names.map((n) => card(n)) });
const turn: TurnNotice = { tone: 'ban', team: 'team2', text: 'Your turn: Ban a killer' };
const run = (...xs: QueueAction[]): AnnounceQueue => xs.reduce(announceReducer, EMPTY_QUEUE);
const shown = (s: AnnounceQueue) => [s.card?.a?.text ?? null, ...s.waiting.map((c) => c.a?.text)];

describe('announceReducer', () => {
  it('shows one card at a time, in order', () => {
    let s = run(push('a', 'b'), push('c'));
    expect(shown(s)).toEqual(['a', 'b', 'c']);
    // Only the card that timed out goes, not the one after it.
    const id = s.card!.id;
    s = announceReducer(announceReducer(s, { type: 'next', id }), { type: 'next', id });
    expect(shown(s)).toEqual(['b', 'c']);
  });

  it('adds the turn to the newest card, or a card of its own only for killer turns', () => {
    const joined = run(push('a'), { type: 'turn', turn, alone: true });
    expect(joined.card).toMatchObject({ a: { text: 'a' }, turn });
    expect(joined.card!.id).toBe(run(push('a')).card!.id);
    expect(run(push('a', 'b'), { type: 'turn', turn, alone: true })).toMatchObject({ card: { turn: null }, waiting: [{ turn }] });
    expect(run({ type: 'turn', turn, alone: true }).card).toMatchObject({ a: null, turn });
    expect(run({ type: 'turn', turn, alone: false }).card).toBeNull();
    // The turn passes: its line goes, and a card that was only about it.
    expect(announceReducer(joined, { type: 'turnOver' }).card).toMatchObject({ a: { text: 'a' }, turn: null });
    expect(run({ type: 'turn', turn, alone: true }, { type: 'turnOver' }).card).toBeNull();
  });

  it('holds back in a hidden tab, then shows the last two and counts the others', () => {
    let s = run(push('old'), { type: 'hidden', hidden: true }, push('a'), push('b', 'c'), push('d'), { type: 'turn', turn, alone: true });
    expect(s.card!.a!.text).toBe('old');
    s = announceReducer(s, { type: 'hidden', hidden: false });
    expect(shown(s)).toEqual(['c', 'd']);
    expect(s.waiting[0]).toMatchObject({ a: { skipped: 2 }, turn });
    // Nothing happened meanwhile: the card from before carries on.
    expect(shown(run(push('old'), { type: 'hidden', hidden: true }, { type: 'hidden', hidden: false }))).toEqual(['old']);
  });

  it('shows nothing over a window that asks for a decision, and forgets what happened meanwhile', () => {
    const covered = run(push('a', 'b'), { type: 'covered', covered: true });
    expect(covered).toMatchObject({ covered: true, card: null, waiting: [] });
    // Not even a turn, with a card of its own or without.
    expect(announceReducer(covered, push('c'))).toBe(covered);
    expect(announceReducer(covered, { type: 'turn', turn, alone: true })).toBe(covered);
    const open = announceReducer(covered, { type: 'covered', covered: false });
    expect(open).toMatchObject({ covered: false, card: null, waiting: [] });
    expect(shown(announceReducer(open, push('d')))).toEqual(['d']);
  });

  it('empties on reset', () => {
    expect(run(push('a', 'b'), { type: 'reset' })).toMatchObject({ card: null, waiting: [] });
  });
});

describe('cardMs', () => {
  const ms = (over: Partial<Announcement>, t: TurnNotice | null = null) => cardMs({ id: 1, a: card('a', over), turn: t });
  it('follows how much there is to read', () => {
    expect(ms({})).toBe(3500);
    expect(ms({ subs: ['x'] })).toBe(5000);
    expect(ms({ rights: [] })).toBe(5000);
    expect(ms({ compact: true })).toBe(1800);
    expect(ms({ notice: true })).toBe(2000);
    expect(ms({}, turn)).toBeGreaterThan(3500);
    expect(cardMs({ id: 1, a: null, turn })).toBe(ANNOUNCE_MS.turn);
  });
});
