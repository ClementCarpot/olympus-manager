BEGIN;
CREATE TABLE IF NOT EXISTS membership_settings (
 id integer PRIMARY KEY CHECK(id=1), auto_create_from timestamptz
);
INSERT INTO membership_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS staff_notifications(
 id bigserial PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('first_login','departure','return')),
 discord_id text NOT NULL REFERENCES users(discord_id),
 display_name text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 discord_message_id text,
 discord_channel_id text
);
CREATE TABLE IF NOT EXISTS staff_notification_reads(
 staff_id text NOT NULL REFERENCES users(discord_id),
 notification_id bigint NOT NULL REFERENCES staff_notifications(id) ON DELETE CASCADE,
 PRIMARY KEY(staff_id,notification_id)
);
CREATE INDEX IF NOT EXISTS staff_notifications_pending_idx ON staff_notifications(id) WHERE discord_message_id IS NULL;
GRANT SELECT,UPDATE ON membership_settings TO olympus;
GRANT SELECT,INSERT,UPDATE ON staff_notifications TO olympus;
GRANT SELECT,INSERT ON staff_notification_reads TO olympus;
GRANT USAGE,SELECT ON SEQUENCE staff_notifications_id_seq TO olympus;
CREATE OR REPLACE FUNCTION olympus_membership_notification() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind text;
BEGIN
 IF TG_OP='INSERT' THEN
  event_kind:='first_login';
 ELSIF OLD.discord_left_at IS NULL AND NEW.discord_left_at IS NOT NULL THEN
  event_kind:='departure';
 ELSIF OLD.discord_left_at IS NOT NULL AND NEW.discord_left_at IS NULL THEN
  event_kind:='return';
 ELSE
  RETURN NEW;
 END IF;
 INSERT INTO staff_notifications(kind,discord_id,display_name) VALUES(event_kind,NEW.discord_id,COALESCE(NEW.nickname,NEW.discord_name));
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS olympus_membership_notification ON users;
CREATE TRIGGER olympus_membership_notification AFTER INSERT OR UPDATE OF discord_left_at ON users
 FOR EACH ROW EXECUTE FUNCTION olympus_membership_notification();
COMMIT;
