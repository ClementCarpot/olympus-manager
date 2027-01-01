BEGIN;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS series_id uuid;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS series_index integer;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS series_count integer;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS recurrence text;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS publish_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS guild_events_series_idx ON guild_events(series_id,series_index) WHERE series_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS guild_events_publish_idx ON guild_events(publish_at,id) WHERE discord_message_id IS NULL AND status='open';
CREATE TABLE IF NOT EXISTS guild_event_series (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES users(discord_id),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 100),
 category text NOT NULL CHECK(category IN ('Donjon','Farm','PvP','Autre')),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=1800),
 capacity integer CHECK(capacity BETWEEN 2 AND 30),
 image bytea,
 recurrence text NOT NULL CHECK(recurrence IN ('daily','weekly','biweekly')),
 anchor_at timestamptz NOT NULL,
 anchor_index integer NOT NULL CHECK(anchor_index>=1),
 duration_ms bigint NOT NULL CHECK(duration_ms BETWEEN 1 AND 86400000),
 next_index integer NOT NULL CHECK(next_index>anchor_index),
 generate_at timestamptz NOT NULL,
 active boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS guild_event_series_due_idx ON guild_event_series(generate_at) WHERE active;
GRANT SELECT,INSERT,UPDATE ON guild_event_series TO olympus;
COMMIT;
