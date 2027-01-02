BEGIN;
ALTER TABLE users ADD COLUMN IF NOT EXISTS discord_left_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS discord_checked_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS discord_check_version bigint NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN IF NOT EXISTS discord_id text REFERENCES users(discord_id);
ALTER TABLE members ADD COLUMN IF NOT EXISTS discord_archived boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS members_discord_id_unique ON members(discord_id) WHERE discord_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_discord_checked_idx ON users(discord_checked_at NULLS FIRST,discord_id);
COMMIT;
