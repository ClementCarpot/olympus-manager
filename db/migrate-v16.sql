BEGIN;
CREATE TABLE IF NOT EXISTS guild_events (
 id bigserial PRIMARY KEY,
 owner_id text NOT NULL REFERENCES users(discord_id),
 request_id uuid NOT NULL UNIQUE,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 100),
 category text NOT NULL CHECK(category IN ('Donjon','Farm','PvP','Autre')),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=1800),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 capacity integer CHECK(capacity BETWEEN 2 AND 30),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','cancelled')),
 version bigint NOT NULL DEFAULT 1,
 synced_version bigint NOT NULL DEFAULT 0,
 discord_message_id text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS guild_event_rsvps (
 event_id bigint NOT NULL REFERENCES guild_events(id) ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES users(discord_id),
 answer text NOT NULL CHECK(answer IN ('yes','no','maybe','wait')),
 joined_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(event_id,user_id)
);
CREATE INDEX IF NOT EXISTS guild_events_date_idx ON guild_events(starts_at);
CREATE INDEX IF NOT EXISTS guild_events_sync_idx ON guild_events(id) WHERE version>synced_version;
GRANT SELECT,INSERT,UPDATE ON guild_events TO olympus;
GRANT SELECT,INSERT,UPDATE,DELETE ON guild_event_rsvps TO olympus;
GRANT USAGE,SELECT ON SEQUENCE guild_events_id_seq TO olympus;
COMMIT;
