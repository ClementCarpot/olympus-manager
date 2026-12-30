CREATE TABLE IF NOT EXISTS members(id serial PRIMARY KEY, name text UNIQUE NOT NULL, rank text NOT NULL);
CREATE TABLE IF NOT EXISTS dues(month text PRIMARY KEY, amount bigint NOT NULL CHECK(amount>=0));
CREATE TABLE IF NOT EXISTS payments(member_id integer REFERENCES members(id), month text REFERENCES dues(month), amount bigint NOT NULL CHECK(amount>=0), PRIMARY KEY(member_id,month));
CREATE TABLE IF NOT EXISTS expenses(id serial PRIMARY KEY, month text NOT NULL, label text NOT NULL, amount bigint NOT NULL CHECK(amount>0));
ALTER TABLE members ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

BEGIN;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS collector_name text, ADD COLUMN IF NOT EXISTS collector_id text, ADD COLUMN IF NOT EXISTS modified_name text, ADD COLUMN IF NOT EXISTS modified_id text, ADD COLUMN IF NOT EXISTS modified_at timestamptz;
CREATE TABLE IF NOT EXISTS payment_history(id bigserial PRIMARY KEY, member_id integer NOT NULL REFERENCES members(id), month text NOT NULL REFERENCES dues(month), old_amount bigint NOT NULL, new_amount bigint NOT NULL, actor_id text NOT NULL, actor_name text NOT NULL, kind text NOT NULL, detail text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS gifts(member_id integer NOT NULL REFERENCES members(id), month text NOT NULL, reason text NOT NULL, actor_id text NOT NULL, actor_name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(member_id,month));
CREATE TABLE IF NOT EXISTS gift_history(id bigserial PRIMARY KEY, member_id integer NOT NULL REFERENCES members(id), month text NOT NULL, reason text NOT NULL, actor_id text NOT NULL, actor_name text NOT NULL, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
COMMIT;
BEGIN;
ALTER TABLE dues ADD COLUMN IF NOT EXISTS provisional boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS cash_movements(id bigserial PRIMARY KEY, member_id integer NOT NULL REFERENCES members(id), month text NOT NULL, allocation_month text NOT NULL, amount bigint NOT NULL CHECK(amount<>0), created_at timestamptz, legacy boolean NOT NULL DEFAULT false);
INSERT INTO cash_movements(member_id,month,allocation_month,amount,legacy)
SELECT member_id,month,month,amount,true FROM payments WHERE amount<>0 AND NOT EXISTS (SELECT 1 FROM cash_movements);
CREATE OR REPLACE FUNCTION olympus_cash_delta() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE delta bigint;
BEGIN
 delta := NEW.amount - CASE WHEN TG_OP='INSERT' THEN 0 ELSE OLD.amount END;
 IF delta<>0 THEN INSERT INTO cash_movements(member_id,month,allocation_month,amount,created_at) VALUES(NEW.member_id,to_char(now() AT TIME ZONE 'Europe/Paris','YYYY-MM'),NEW.month,delta,now()); END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS olympus_cash_delta ON payments;
CREATE TRIGGER olympus_cash_delta AFTER INSERT OR UPDATE OF amount ON payments FOR EACH ROW EXECUTE FUNCTION olympus_cash_delta();
GRANT SELECT,INSERT ON cash_movements TO olympus;
GRANT USAGE,SELECT ON SEQUENCE cash_movements_id_seq TO olympus;
GRANT SELECT,INSERT ON payment_history,gift_history TO olympus;
GRANT SELECT,INSERT,UPDATE,DELETE ON gifts TO olympus;
GRANT USAGE,SELECT ON SEQUENCE payment_history_id_seq,gift_history_id_seq TO olympus;
COMMIT;
BEGIN;
CREATE TABLE IF NOT EXISTS users(discord_id text PRIMARY KEY, discord_name text NOT NULL, nickname text, nickname_key text UNIQUE, avatar text, role text NOT NULL, bio text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS characters(id serial PRIMARY KEY, owner_id text NOT NULL REFERENCES users(discord_id), name text NOT NULL, class text NOT NULL, sex text NOT NULL CHECK(sex IN ('male','female')), level integer CHECK(level BETWEEN 1 AND 200), description text NOT NULL DEFAULT '', principal boolean NOT NULL DEFAULT false);
CREATE UNIQUE INDEX IF NOT EXISTS characters_one_principal ON characters(owner_id) WHERE principal;
GRANT SELECT,INSERT,UPDATE ON users TO olympus;
GRANT SELECT,INSERT,UPDATE,DELETE ON characters TO olympus;
GRANT USAGE,SELECT ON SEQUENCE characters_id_seq TO olympus;
COMMIT;
