CREATE TABLE IF NOT EXISTS evolutions (
  version INTEGER PRIMARY KEY,
  review_id TEXT NOT NULL UNIQUE,
  reviewed_version INTEGER NOT NULL,
  author TEXT NOT NULL,
  rating INTEGER NOT NULL,
  comment TEXT NOT NULL,
  changes TEXT NOT NULL,
  config TEXT NOT NULL,
  engine TEXT NOT NULL,
  created_at TEXT NOT NULL
);
