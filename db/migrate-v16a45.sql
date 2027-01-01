BEGIN;
-- The API restricts this operation to staff and historical events.
-- Existing ON DELETE CASCADE removes only this event's RSVP records.
GRANT DELETE ON TABLE guild_events TO olympus;
COMMIT;
