BEGIN;
-- Backfill only on the first application: later runs must not mark managed profiles as logged in.
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='first_login_at') THEN
  ALTER TABLE users ADD COLUMN first_login_at timestamptz;
  UPDATE users SET first_login_at=created_at;
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS discord_roster(
 discord_id text PRIMARY KEY, discord_name text NOT NULL, username text NOT NULL, guild_name text NOT NULL,
 role text NOT NULL CHECK(role IN ('staff','member')), seen_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON discord_roster TO olympus;
CREATE OR REPLACE FUNCTION olympus_membership_notification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.first_login_at IS NOT NULL THEN
   INSERT INTO staff_notifications(kind,discord_id,display_name) VALUES('first_login',NEW.discord_id,COALESCE(NEW.nickname,NEW.discord_name));
  END IF;
 ELSE
  IF OLD.first_login_at IS NULL AND NEW.first_login_at IS NOT NULL THEN
   INSERT INTO staff_notifications(kind,discord_id,display_name) VALUES('first_login',NEW.discord_id,COALESCE(NEW.nickname,NEW.discord_name));
  END IF;
  IF OLD.discord_left_at IS NULL AND NEW.discord_left_at IS NOT NULL THEN
   INSERT INTO staff_notifications(kind,discord_id,display_name) VALUES('departure',NEW.discord_id,COALESCE(NEW.nickname,NEW.discord_name));
  ELSIF OLD.discord_left_at IS NOT NULL AND NEW.discord_left_at IS NULL THEN
   INSERT INTO staff_notifications(kind,discord_id,display_name) VALUES('return',NEW.discord_id,COALESCE(NEW.nickname,NEW.discord_name));
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS olympus_membership_notification ON users;
CREATE TRIGGER olympus_membership_notification AFTER INSERT OR UPDATE OF discord_left_at,first_login_at ON users
 FOR EACH ROW EXECUTE FUNCTION olympus_membership_notification();
ALTER TABLE staff_notification_reads ADD COLUMN IF NOT EXISTS dismissed_at timestamptz;
GRANT UPDATE(dismissed_at) ON staff_notification_reads TO olympus;
COMMIT;
