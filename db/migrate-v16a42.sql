BEGIN;
-- Existing permanent series keep their previous behavior. Newly created series
-- default to no automatic organizer RSVP.
ALTER TABLE guild_event_series ADD COLUMN IF NOT EXISTS auto_join boolean NOT NULL DEFAULT true;
ALTER TABLE guild_event_series ALTER COLUMN auto_join SET DEFAULT false;
COMMIT;
