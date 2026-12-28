// Drafts this browser took part in, listed on the home page so that a closed room or result can be
// found again. Only the way back is kept (ids and names); the room and the result stay on the server.
import { ID_RE, LIFETIME_MS, sideNamesOf, type RoomView, type SideNames } from '@pb/core';

const KEY = 'pb.recent';
const CHANGE_EVENT = 'pb-recent-change';
export const RECENT_MAX = 10;
/** As long as a completed room lives, and well within the life of its result. */
export const RECENT_MS = LIFETIME_MS.completedRoom;

const STATUSES = ['drafting', 'complete', 'finalized'] as const;
export type RecentStatus = (typeof STATUSES)[number];

export interface RecentDraft {
  roomId: string;
  /** Null until the result is finalized. */
  resultId: string | null;
  title: string;
  /** '' for a side without a name yet: shown as a translated placeholder. */
  teamNames: [string, string];
  sideNames: SideNames;
  /** As last seen here: the draft may have gone on since. */
  status: RecentStatus;
  /** The draft's last event this browser saw (server time), not the last visit. */
  updatedAt: number;
}

const isId = (x: unknown): x is string => typeof x === 'string' && ID_RE.test(x);

function parse(x: unknown): RecentDraft | null {
  if (typeof x !== 'object' || x === null) return null;
  const e = x as Partial<Record<keyof RecentDraft, unknown>>;
  const names = e.teamNames;
  if (!isId(e.roomId) || (e.resultId !== null && !isId(e.resultId))) return null;
  if (typeof e.title !== 'string' || typeof e.updatedAt !== 'number' || !Number.isFinite(e.updatedAt)) return null;
  if (!Array.isArray(names) || names.length !== 2 || !names.every((n) => typeof n === 'string')) return null;
  if (e.sideNames !== 'fixed' && e.sideNames !== 'captain' && e.sideNames !== 'player') return null;
  if (!STATUSES.includes(e.status as RecentStatus)) return null;
  return {
    roomId: e.roomId,
    resultId: e.resultId,
    title: e.title,
    teamNames: [names[0], names[1]] as [string, string],
    sideNames: e.sideNames,
    status: e.status as RecentStatus,
    updatedAt: e.updatedAt,
  };
}

/** Newest first, without entries past their time. */
export function listRecent(now = Date.now()): RecentDraft[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .flatMap((x) => parse(x) ?? [])
      .filter((e) => e.updatedAt > now - RECENT_MS)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

function write(list: RecentDraft[]): void {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    /* storage unavailable: no list */
  }
}

/** Adds the draft, or replaces what was known about it. */
export function saveRecent(entry: RecentDraft): void {
  const list = listRecent();
  const old = list.find((e) => e.roomId === entry.roomId);
  if (old && JSON.stringify(old) === JSON.stringify(entry)) return;
  write([entry, ...list.filter((e) => e !== old)].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, RECENT_MAX));
}

export function removeRecent(roomId: string): void {
  const list = listRecent();
  if (list.some((e) => e.roomId === roomId)) write(list.filter((e) => e.roomId !== roomId));
}

/** The room can't be opened any more from here. A result outlives its room, so an entry with one stays. */
export function roomGone(roomId: string): void {
  if (!listRecent().find((e) => e.roomId === roomId)?.resultId) removeRecent(roomId);
}

/** Keeps the list in step with a room as its participant sees it. */
export function recordRoom(view: RoomView): void {
  // Nothing to come back for: an abandoned draft has no result.
  if (view.status === 'abandoned') return removeRecent(view.roomId);
  if (view.status === 'lobby') return;
  saveRecent({
    roomId: view.roomId,
    resultId: view.resultId,
    title: view.config.title,
    teamNames: [view.teams[0].name, view.teams[1].name],
    sideNames: sideNamesOf(view.config),
    status: view.status,
    updatedAt: view.history.at(-1)?.at ?? view.startedAt ?? view.createdAt,
  });
}

/** Drops entries past their time from storage, not only from the list. */
export function pruneRecent(): void {
  try {
    if (localStorage.getItem(KEY) === null) return;
    const kept = listRecent();
    const raw = kept.length ? JSON.stringify(kept) : null;
    if (raw !== localStorage.getItem(KEY)) write(kept);
  } catch {
    /* ignore */
  }
}

/** Changes made in this tab or another one. */
export function onRecentChange(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) cb();
  };
  window.addEventListener(CHANGE_EVENT, cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, cb);
    window.removeEventListener('storage', onStorage);
  };
}
