BEGIN;
CREATE TABLE IF NOT EXISTS users(discord_id text PRIMARY KEY, discord_name text NOT NULL, nickname text, nickname_key text UNIQUE, avatar text, role text NOT NULL, bio text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS characters(id serial PRIMARY KEY, owner_id text NOT NULL REFERENCES users(discord_id), name text NOT NULL, class text NOT NULL, sex text NOT NULL CHECK(sex IN ('male','female')), level integer CHECK(level BETWEEN 1 AND 200), description text NOT NULL DEFAULT '', principal boolean NOT NULL DEFAULT false);
CREATE UNIQUE INDEX IF NOT EXISTS characters_one_principal ON characters(owner_id) WHERE principal;
GRANT SELECT,INSERT,UPDATE ON users TO olympus;
GRANT SELECT,INSERT,UPDATE,DELETE ON characters TO olympus;
GRANT USAGE,SELECT ON SEQUENCE characters_id_seq TO olympus;
COMMIT;
