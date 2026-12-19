// D1: shared results, the room index, creator blocks, server-saved configurations and usage counters.
//
// ensureSchema mirrors migrations/*.sql so local dev (each tool with its own local D1 state) works
// without a manual migration step. Idempotent; runs once per isolate.
import { savedLifetimeMs, type ResultDoc, type RoomStatus, type SavedContent, type SavedKind } from '@pb/core';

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
      db.prepare(
        'CREATE TABLE IF NOT EXISTS saved_configs (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, json TEXT NOT NULL, manage_hash TEXT NOT NULL, copy_token TEXT NOT NULL, copy_hash TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_used_at INTEGER NOT NULL, creator_ip_hash TEXT)',
      ),
      db.prepare('CREATE INDEX IF NOT EXISTS saved_configs_last_used ON saved_configs (last_used_at)'),
      db.prepare('CREATE INDEX IF NOT EXISTS saved_configs_creator ON saved_configs (creator_ip_hash)'),
      db.prepare('CREATE TABLE IF NOT EXISTS usage_daily (day TEXT PRIMARY KEY, rooms INTEGER NOT NULL DEFAULT 0, saved INTEGER NOT NULL DEFAULT 0)'),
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
export async function purgeExpired(
  db: D1Database,
  now: number,
): Promise<{ results: number; rooms: number; blocks: number; saved: number }> {
  await ensureSchema(db);
  const [r, ro, b, s] = await db.batch([
    db.prepare('DELETE FROM results WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM rooms WHERE expires_at <= ?').bind(now - INDEX_EXPIRY_SLACK_MS),
    db.prepare('DELETE FROM creator_blocks WHERE until <= ?').bind(now),
    // Templates outlive the other kinds, so the first condition (on the indexed column) covers them all.
    db
      .prepare("DELETE FROM saved_configs WHERE last_used_at <= ? AND (kind <> 'template' OR last_used_at <= ?)")
      .bind(now - savedLifetimeMs('ruleset'), now - savedLifetimeMs('template')),
  ]);
  return { results: r?.meta.changes ?? 0, rooms: ro?.meta.changes ?? 0, blocks: b?.meta.changes ?? 0, saved: s?.meta.changes ?? 0 };
}

// ----------------------------------------------------------------------------- usage counters

/** UTC day of a timestamp, as YYYY-MM-DD. */
export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Count one created room or saved configuration (best effort: a failure only loses a count). */
export async function countUsage(db: D1Database, what: 'rooms' | 'saved', now: number): Promise<void> {
  try {
    await ensureSchema(db);
    await db
      .prepare(`INSERT INTO usage_daily (day, ${what}) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET ${what} = ${what} + 1`)
      .bind(utcDay(now))
      .run();
  } catch (e) {
    console.error('usage count failed', what, e);
  }
}

// ----------------------------------------------------------------------------- saved configurations

export interface SavedRow {
  id: string;
  kind: SavedKind;
  name: string;
  content: SavedContent;
  manageHash: string;
  copyToken: string;
  copyHash: string;
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number;
  creatorIpHash: string | null;
}

interface SavedDbRow {
  id: string;
  kind: string;
  name: string;
  json: string;
  manage_hash: string;
  copy_token: string;
  copy_hash: string;
  created_at: number;
  updated_at: number;
  last_used_at: number;
  creator_ip_hash: string | null;
}

export async function insertSaved(db: D1Database, r: SavedRow): Promise<void> {
  await ensureSchema(db);
  await db
    .prepare(
      'INSERT INTO saved_configs (id, kind, name, json, manage_hash, copy_token, copy_hash, created_at, updated_at, last_used_at, creator_ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(r.id, r.kind, r.name, JSON.stringify(r.content), r.manageHash, r.copyToken, r.copyHash, r.createdAt, r.updatedAt, r.lastUsedAt, r.creatorIpHash)
    .run();
}

export async function readSaved(db: D1Database, id: string): Promise<SavedRow | null> {
  await ensureSchema(db);
  const r = await db.prepare('SELECT * FROM saved_configs WHERE id = ?').bind(id).first<SavedDbRow>();
  if (!r) return null;
  return {
    id: r.id,
    kind: r.kind as SavedKind,
    name: r.name,
    content: JSON.parse(r.json) as SavedContent,
    manageHash: r.manage_hash,
    copyToken: r.copy_token,
    copyHash: r.copy_hash,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    lastUsedAt: r.last_used_at,
    creatorIpHash: r.creator_ip_hash,
  };
}

/** Record a use (its lifetime starts over). */
export async function touchSaved(db: D1Database, id: string, now: number): Promise<void> {
  await ensureSchema(db);
  await db.prepare('UPDATE saved_configs SET last_used_at = ? WHERE id = ?').bind(now, id).run();
}

export async function updateSavedContent(db: D1Database, id: string, content: SavedContent, name: string, now: number): Promise<void> {
  await ensureSchema(db);
  await db
    .prepare('UPDATE saved_configs SET json = ?, name = ?, updated_at = ?, last_used_at = ? WHERE id = ?')
    .bind(JSON.stringify(content), name, now, now, id)
    .run();
}

export async function replaceSavedCopyToken(db: D1Database, id: string, token: string, hash: string, now: number): Promise<void> {
  await ensureSchema(db);
  await db.prepare('UPDATE saved_configs SET copy_token = ?, copy_hash = ?, last_used_at = ? WHERE id = ?').bind(token, hash, now, id).run();
}

export async function deleteSaved(db: D1Database, id: string): Promise<void> {
  await ensureSchema(db);
  await db.prepare('DELETE FROM saved_configs WHERE id = ?').bind(id).run();
}
