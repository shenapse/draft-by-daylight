-- Server-saved rulesets and killer pools, kept for 7 days since last use. The management secret is
-- stored only as a hash (its holder already has it). The copy secret is also stored as given, so the
-- management page can show the copy link again.
CREATE TABLE IF NOT EXISTS saved_configs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  json TEXT NOT NULL,
  manage_hash TEXT NOT NULL,
  copy_token TEXT NOT NULL,
  copy_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  creator_ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS saved_configs_last_used ON saved_configs (last_used_at);
CREATE INDEX IF NOT EXISTS saved_configs_creator ON saved_configs (creator_ip_hash);

-- Daily counters for the administrator's usage overview (UTC days, YYYY-MM-DD).
CREATE TABLE IF NOT EXISTS usage_daily (
  day TEXT PRIMARY KEY,
  rooms INTEGER NOT NULL DEFAULT 0,
  saved INTEGER NOT NULL DEFAULT 0
);
