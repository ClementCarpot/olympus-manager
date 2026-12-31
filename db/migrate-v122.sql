BEGIN;
CREATE TABLE IF NOT EXISTS login_sessions(token_hash text PRIMARY KEY, discord_id text NOT NULL REFERENCES users(discord_id), discord_name text NOT NULL, role text NOT NULL CHECK(role IN ('staff','member')), access_token text NOT NULL, refresh_token text NOT NULL, token_expires timestamptz NOT NULL, checked_at timestamptz NOT NULL, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS login_sessions_expiry ON login_sessions(expires_at);
GRANT SELECT,INSERT,UPDATE,DELETE ON login_sessions TO olympus;
COMMIT;
