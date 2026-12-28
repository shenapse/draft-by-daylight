import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomView } from '@pb/core';
import { listRecent, pruneRecent, RECENT_MAX, RECENT_MS, recordRoom, removeRecent, roomGone, saveRecent, type RecentDraft } from '../src/lib/recent';

const store = new Map<string, string>();
const setItem = vi.fn((k: string, v: string) => void store.set(k, v));
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem, removeItem: (k: string) => void store.delete(k) });
vi.stubGlobal('window', { dispatchEvent: () => true });

const id = (n: number) => String(n).padStart(22, 'r');
const draft = (n: number, o: Partial<RecentDraft> = {}): RecentDraft => ({
  roomId: id(n),
  resultId: null,
  title: `Draft ${n}`,
  teamNames: ['A', 'B'],
  sideNames: 'fixed',
  status: 'drafting',
  updatedAt: Date.now() - n * 1000,
  ...o,
});
const view = (o: object = {}) =>
  ({
    roomId: id(1),
    resultId: null,
    status: 'drafting',
    config: { title: 'Scrim', sideNames: 'captain' },
    teams: [{ name: 'Aki' }, { name: '' }],
    createdAt: 1,
    startedAt: 2,
    history: [{ at: Date.now() - 5000 }],
    ...o,
  }) as unknown as RoomView;

beforeEach(() => {
  store.clear();
  setItem.mockClear();
});

describe('recent drafts', () => {
  it('lists the newest first and keeps the latest ones only', () => {
    for (let n = RECENT_MAX + 2; n >= 1; n--) saveRecent(draft(n));
    expect(listRecent().map((e) => e.roomId)).toEqual(Array.from({ length: RECENT_MAX }, (_, i) => id(i + 1)));
  });

  it('forgets a draft 7 days after its last event, in storage too', () => {
    saveRecent(draft(1));
    saveRecent(draft(2));
    expect(listRecent(Date.now() + RECENT_MS)).toEqual([]);
    store.set('pb.recent', JSON.stringify([draft(1), draft(2, { updatedAt: Date.now() - RECENT_MS - 1 })]));
    pruneRecent();
    expect(JSON.parse(store.get('pb.recent')!)).toHaveLength(1);
  });

  it('skips broken entries and broken storage', () => {
    store.set('pb.recent', JSON.stringify([draft(1), null, { ...draft(2), roomId: '../x' }, { ...draft(3), teamNames: ['A'] }, { ...draft(4), status: 'lobby' }]));
    expect(listRecent()).toEqual([draft(1, { updatedAt: listRecent()[0]!.updatedAt })]);
    store.set('pb.recent', '{');
    expect(listRecent()).toEqual([]);
  });

  it('follows a room from its start to its result, one entry throughout', () => {
    recordRoom(view({ status: 'lobby' }));
    expect(listRecent()).toEqual([]);
    const v = view();
    recordRoom(v);
    expect(listRecent()).toMatchObject([{ title: 'Scrim', teamNames: ['Aki', ''], sideNames: 'captain', status: 'drafting', updatedAt: v.history[0]!.at }]);
    recordRoom(v); // the same state again (a reconnect) writes nothing
    expect(setItem).toHaveBeenCalledTimes(1);
    recordRoom(view({ status: 'finalized', resultId: id(9) }));
    expect(listRecent()).toMatchObject([{ status: 'finalized', resultId: id(9) }]);
  });

  it('drops abandoned drafts and rooms that are gone, unless there is a result', () => {
    recordRoom(view());
    recordRoom(view({ status: 'abandoned' }));
    expect(listRecent()).toEqual([]);
    saveRecent(draft(1));
    saveRecent(draft(2, { status: 'finalized', resultId: id(9) }));
    roomGone(id(1));
    roomGone(id(2));
    expect(listRecent().map((e) => e.roomId)).toEqual([id(2)]);
    removeRecent(id(2));
    expect(listRecent()).toEqual([]);
  });
});
