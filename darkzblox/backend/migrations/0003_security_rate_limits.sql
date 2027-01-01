-- Atomic per-key rate windows for authentication endpoints.
CREATE TABLE IF NOT EXISTS rate_limits (
  rate_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_start);
INSERT OR IGNORE INTO schema_migrations(version,applied_at)
VALUES('0003_security_rate_limits',CAST(strftime('%s','now') AS INTEGER));
