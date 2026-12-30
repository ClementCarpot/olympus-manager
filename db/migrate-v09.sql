BEGIN;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS collector_name text, ADD COLUMN IF NOT EXISTS collector_id text, ADD COLUMN IF NOT EXISTS modified_name text, ADD COLUMN IF NOT EXISTS modified_id text, ADD COLUMN IF NOT EXISTS modified_at timestamptz;
CREATE TABLE IF NOT EXISTS payment_history(id bigserial PRIMARY KEY, member_id integer NOT NULL REFERENCES members(id), month text NOT NULL REFERENCES dues(month), old_amount bigint NOT NULL, new_amount bigint NOT NULL, actor_id text NOT NULL, actor_name text NOT NULL, kind text NOT NULL, detail text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS gifts(member_id integer NOT NULL REFERENCES members(id), month text NOT NULL, reason text NOT NULL, actor_id text NOT NULL, actor_name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(member_id,month));
CREATE TABLE IF NOT EXISTS gift_history(id bigserial PRIMARY KEY, member_id integer NOT NULL REFERENCES members(id), month text NOT NULL, reason text NOT NULL, actor_id text NOT NULL, actor_name text NOT NULL, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
COMMIT;
