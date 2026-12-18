-- Shared, read-only draft results. Written by a room when it is finalized; outlive the room.
CREATE TABLE IF NOT EXISTS results (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  json TEXT NOT NULL,
  completed_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS results_expires_at ON results (expires_at);

-- Small index of live rooms (the room itself lives in its Durable Object). Each room deletes its
-- row when it expires; the hourly cron removes rows left behind. expires_at may lag the room's
-- real expiry by up to an hour.
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  status TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  creator_ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS rooms_expires_at ON rooms (expires_at);
CREATE INDEX IF NOT EXISTS rooms_creator ON rooms (creator_ip_hash);

-- Creators refused room creation (written by the release-2 admin console).
CREATE TABLE IF NOT EXISTS creator_blocks (
  ip_hash TEXT PRIMARY KEY,
  until INTEGER NOT NULL,
  reason TEXT
);
