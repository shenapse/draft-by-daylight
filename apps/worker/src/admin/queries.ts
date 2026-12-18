// D1 reads and writes for the service administrator console.
import type { RoomStatus } from '@pb/core';
import { ensureSchema, utcDay } from '../db';

const DAY = 24 * 3600_000;

export interface Usage {
  liveRooms: Record<RoomStatus, number>;
  liveResults: number;
  liveSaved: number;
  activeBlocks: number;
  /** Most recent first; days without activity included. */
  days: { day: string; rooms: number; saved: number; results: number }[];
  totals: { rooms7: number; rooms30: number; saved30: number; results30: number };
}

export async function usage(db: D1Database, now: number, days = 14): Promise<Usage> {
  await ensureSchema(db);
  const since30 = utcDay(now - 29 * DAY);
  const [byStatus, results, saved, blocks, daily, finished] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT status, COUNT(*) AS n FROM rooms WHERE expires_at > ? GROUP BY status').bind(now),
    db.prepare('SELECT COUNT(*) AS n FROM results WHERE expires_at > ?').bind(now),
    db.prepare('SELECT COUNT(*) AS n FROM saved_configs'),
    db.prepare('SELECT COUNT(*) AS n FROM creator_blocks WHERE until > ?').bind(now),
    db.prepare('SELECT day, rooms, saved FROM usage_daily WHERE day >= ? ORDER BY day DESC').bind(since30),
    // Results live 30 days, so the last 30 days of completions are all still here.
    db.prepare("SELECT strftime('%Y-%m-%d', completed_at / 1000, 'unixepoch') AS day, COUNT(*) AS n FROM results WHERE completed_at >= ? GROUP BY day").bind(
      Date.parse(`${since30}T00:00:00Z`),
    ),
  ]);
  const liveRooms: Record<RoomStatus, number> = { lobby: 0, drafting: 0, complete: 0, finalized: 0, abandoned: 0 };
  for (const r of byStatus!.results) liveRooms[r.status as RoomStatus] = Number(r.n);
  const count = (r: D1Result<Record<string, unknown>> | undefined) => Number(r?.results[0]?.n ?? 0);
  const perDay = new Map<string, { rooms: number; saved: number; results: number }>();
  for (const r of daily!.results) perDay.set(String(r.day), { rooms: Number(r.rooms), saved: Number(r.saved), results: 0 });
  for (const r of finished!.results) {
    const k = String(r.day);
    perDay.set(k, { rooms: 0, saved: 0, ...perDay.get(k), results: Number(r.n) });
  }
  const all30 = Array.from({ length: 30 }, (_, i) => {
    const day = utcDay(now - i * DAY);
    return { day, rooms: 0, saved: 0, results: 0, ...perDay.get(day) };
  });
  const sum = (xs: typeof all30, k: 'rooms' | 'saved' | 'results') => xs.reduce((a, x) => a + x[k], 0);
  return {
    liveRooms,
    liveResults: count(results),
    liveSaved: count(saved),
    activeBlocks: count(blocks),
    days: all30.slice(0, days),
    totals: { rooms7: sum(all30.slice(0, 7), 'rooms'), rooms30: sum(all30, 'rooms'), saved30: sum(all30, 'saved'), results30: sum(all30, 'results') },
  };
}

export interface CreatorRow {
  ipHash: string;
  rooms: number;
  saved: number;
  lastAt: number;
  blockedUntil: number | null;
}

/** Creators with the most live rooms and saved configurations created since `since`. */
export async function topCreators(db: D1Database, since: number, now: number, limit = 20): Promise<CreatorRow[]> {
  await ensureSchema(db);
  const { results } = await db
    .prepare(
      `SELECT c.ip_hash, SUM(c.rooms) AS rooms, SUM(c.saved) AS saved, MAX(c.last_at) AS last_at, b.until AS until
       FROM (
         SELECT creator_ip_hash AS ip_hash, COUNT(*) AS rooms, 0 AS saved, MAX(created_at) AS last_at FROM rooms
           WHERE created_at >= ? AND creator_ip_hash IS NOT NULL GROUP BY creator_ip_hash
         UNION ALL
         SELECT creator_ip_hash, 0, COUNT(*), MAX(created_at) FROM saved_configs
           WHERE created_at >= ? AND creator_ip_hash IS NOT NULL GROUP BY creator_ip_hash
       ) c
       LEFT JOIN creator_blocks b ON b.ip_hash = c.ip_hash AND b.until > ?
       GROUP BY c.ip_hash ORDER BY SUM(c.rooms) + SUM(c.saved) DESC, MAX(c.last_at) DESC LIMIT ?`,
    )
    .bind(since, since, now, limit)
    .all<{ ip_hash: string; rooms: number; saved: number; last_at: number; until: number | null }>();
  return results.map((r) => ({ ipHash: r.ip_hash, rooms: r.rooms, saved: r.saved, lastAt: r.last_at, blockedUntil: r.until ?? null }));
}

export interface RoomRow {
  id: string;
  createdAt: number;
  updatedAt: number;
  status: RoomStatus;
  expiresAt: number;
  creatorIpHash: string | null;
}

interface RoomDbRow {
  id: string;
  created_at: number;
  updated_at: number;
  status: string;
  expires_at: number;
  creator_ip_hash: string | null;
}

const roomOf = (r: RoomDbRow): RoomRow => ({
  id: r.id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  status: r.status as RoomStatus,
  expiresAt: r.expires_at,
  creatorIpHash: r.creator_ip_hash,
});

export async function listRooms(db: D1Database, f: { status?: RoomStatus; creator?: string; limit?: number }): Promise<RoomRow[]> {
  await ensureSchema(db);
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.status) {
    where.push('status = ?');
    args.push(f.status);
  }
  if (f.creator) {
    where.push('creator_ip_hash = ?');
    args.push(f.creator);
  }
  const sql = `SELECT * FROM rooms ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`;
  const { results } = await db
    .prepare(sql)
    .bind(...args, f.limit ?? 100)
    .all<RoomDbRow>();
  return results.map(roomOf);
}

export async function getRoom(db: D1Database, id: string): Promise<RoomRow | null> {
  await ensureSchema(db);
  const r = await db.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first<RoomDbRow>();
  return r ? roomOf(r) : null;
}

export async function resultsOfRoom(db: D1Database, roomId: string): Promise<{ id: string; expiresAt: number }[]> {
  await ensureSchema(db);
  const { results } = await db.prepare('SELECT id, expires_at FROM results WHERE room_id = ?').bind(roomId).all<{ id: string; expires_at: number }>();
  return results.map((r) => ({ id: r.id, expiresAt: r.expires_at }));
}

/** Delete a room's index row and shared results (after the room itself was closed). */
export async function eraseRoomRows(db: D1Database, roomId: string): Promise<void> {
  await ensureSchema(db);
  await db.batch([db.prepare('DELETE FROM results WHERE room_id = ?').bind(roomId), db.prepare('DELETE FROM rooms WHERE id = ?').bind(roomId)]);
}

export async function deleteRoomRow(db: D1Database, roomId: string): Promise<void> {
  await ensureSchema(db);
  await db.prepare('DELETE FROM rooms WHERE id = ?').bind(roomId).run();
}

export interface BlockRow {
  ipHash: string;
  until: number;
  reason: string | null;
}

export async function listBlocks(db: D1Database, now: number): Promise<BlockRow[]> {
  await ensureSchema(db);
  const { results } = await db
    .prepare('SELECT ip_hash, until, reason FROM creator_blocks WHERE until > ? ORDER BY until DESC')
    .bind(now)
    .all<{ ip_hash: string; until: number; reason: string | null }>();
  return results.map((r) => ({ ipHash: r.ip_hash, until: r.until, reason: r.reason }));
}

/** Block (or extend/shorten an existing block of) a creator. */
export async function blockCreator(db: D1Database, ipHash: string, until: number, reason: string | null): Promise<void> {
  await ensureSchema(db);
  await db
    .prepare('INSERT INTO creator_blocks (ip_hash, until, reason) VALUES (?, ?, ?) ON CONFLICT(ip_hash) DO UPDATE SET until = excluded.until, reason = excluded.reason')
    .bind(ipHash, until, reason)
    .run();
}

export async function unblockCreator(db: D1Database, ipHash: string): Promise<void> {
  await ensureSchema(db);
  await db.prepare('DELETE FROM creator_blocks WHERE ip_hash = ?').bind(ipHash).run();
}
