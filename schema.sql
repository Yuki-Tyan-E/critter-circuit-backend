CREATE TABLE IF NOT EXISTS streams (
  key TEXT PRIMARY KEY,
  buffer TEXT NOT NULL,
  symbols INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  format_version INTEGER NOT NULL,
  balance INTEGER NOT NULL,
  pack INTEGER NOT NULL,
  round INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  payload_hex TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teams_pack_round ON teams (pack, round, id);
