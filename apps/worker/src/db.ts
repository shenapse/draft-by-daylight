// D1: shared results, the room index and creator blocks.
//
// ensureSchema mirrors migrations/*.sql so local dev (each tool with its own local D1 state) works
// without a manual migration step. Idempotent; runs once per isolate.
import type { ResultDoc, RoomStatus } from '@pb/core';

let schemaReady: Promise<unknown> | null = null;

export function ensureSchema(db: D1Database, force = false): Promise<unknown> {
  if (force) schemaReady = null;
  schemaReady ??= db
    .batch([
      db.prepare(
        'CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, json TEXT NOT NULL, completed_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)',
      ),
      db.prepare('CREATE INDEX IF NOT EXISTS results_expires_at ON results (expires_at)'),
      db.prepare(
        'CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, status TEXT NOT NULL, expires_at INTEGER NOT NULL, creator_ip_hash TEXT)',
      ),
      db.prepare('CREATE INDEX IF NOT EXISTS rooms_expires_at ON rooms (expires_at)'),
      db.prepare('CREATE INDEX IF NOT EXISTS rooms_creator ON rooms (creator_ip_hash)'),
      db.prepare('CREATE TABLE IF NOT EXISTS creator_blocks (ip_hash TEXT PRIMARY KEY, until INTEGER NOT NULL, reason TEXT)'),
    ])
    .catch((e) => {
      schemaReady = null;
      throw e;
    });
  return schemaReady;
}

export async function isCreatorBlocked(db: D1Database, ipHash: string, now: number): Promise<boolean> {
  await ensureSchema(db);
  const row = await db.prepare('SELECT until FROM creator_blocks WHERE ip_hash = ?').bind(ipHash).first<{ until: number }>();
  return !!row && row.until > now;
}

export interface RoomIndexRow {
  id: string;
  createdAt: number;
  status: RoomStatus;
  expiresAt: number;
  creatorIpHash: string | null;
}

export async function insertRoomIndex(db: D1Database, r: RoomIndexRow): Promise<void> {
  await ensureSchema(db);
  await db
    .prepare(
      'INSERT INTO rooms (id, created_at, updated_at, status, expires_at, creator_ip_hash) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
    )
    .bind(r.id, r.createdAt, r.createdAt, r.status, r.expiresAt, r.creatorIpHash)
    .run();
}

export async function updateRoomIndex(db: D1Database, id: string, status: RoomStatus, expiresAt: number, now: number): Promise<void> {
  await ensureSchema(db);
  await db.prepare('UPDATE rooms SET status = ?, expires_at = ?, updated_at = ? WHERE id = ?').bind(status, expiresAt, now, id).run();
}

export async function deleteRoomIndex(db: D1Database, id: string): Promise<void> {
  await ensureSchema(db);
  await db.prepare('DELETE FROM rooms WHERE id = ?').bind(id).run();
}

/** Idempotent: the same result written twice leaves one row with the same content. */
export async function upsertResult(db: D1Database, roomId: string, doc: ResultDoc): Promise<void> {
  await ensureSchema(db);
  await db
    .prepare(
      'INSERT INTO results (id, room_id, json, completed_at, expires_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, completed_at = excluded.completed_at, expires_at = excluded.expires_at',
    )
    .bind(doc.resultId, roomId, JSON.stringify(doc), doc.completedAt, doc.expiresAt)
    .run();
}

export async function readResult(db: D1Database, id: string): Promise<{ json: string; expiresAt: number } | null> {
  await ensureSchema(db);
  const row = await db.prepare('SELECT json, expires_at FROM results WHERE id = ?').bind(id).first<{ json: string; expires_at: number }>();
  return row ? { json: row.json, expiresAt: row.expires_at } : null;
}

/** Room index rows may lag the room's real expiry by up to this much (see the DO's index sync). */
export const INDEX_EXPIRY_SLACK_MS = 2 * 3600_000;

/** Hourly cleanup. Returns the number of rows removed per table. */
export async function purgeExpired(db: D1Database, now: number): Promise<{ results: number; rooms: number; blocks: number }> {
  await ensureSchema(db);
  const [r, ro, b] = await db.batch([
    db.prepare('DELETE FROM results WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM rooms WHERE expires_at <= ?').bind(now - INDEX_EXPIRY_SLACK_MS),
    db.prepare('DELETE FROM creator_blocks WHERE until <= ?').bind(now),
  ]);
  return { results: r?.meta.changes ?? 0, rooms: ro?.meta.changes ?? 0, blocks: b?.meta.changes ?? 0 };
}
