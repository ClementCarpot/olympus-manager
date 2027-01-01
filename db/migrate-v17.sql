BEGIN;
-- Snapshot the explicit choice. Existing RSVP rows are kept, but no character
-- is guessed from the profile. A later profile rename/deletion won't rewrite history.
ALTER TABLE guild_event_rsvps ADD COLUMN IF NOT EXISTS character_id integer;
ALTER TABLE guild_event_rsvps ADD COLUMN IF NOT EXISTS character_name text;
ALTER TABLE guild_event_rsvps ADD COLUMN IF NOT EXISTS character_class text;
COMMIT;
