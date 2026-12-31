BEGIN;
CREATE TABLE IF NOT EXISTS defense_months(month text PRIMARY KEY, published_at timestamptz, published_by text, ranking jsonb);
CREATE TABLE IF NOT EXISTS defense_fights(id bigserial PRIMARY KEY, month text NOT NULL REFERENCES defense_months(month), sha256 text UNIQUE NOT NULL, phash text NOT NULL, source jsonb NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')), result jsonb, created_by text NOT NULL, reviewed_by text, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS defense_fights_month_idx ON defense_fights(month);
GRANT SELECT,INSERT,UPDATE ON defense_months,defense_fights TO olympus;
GRANT USAGE,SELECT ON SEQUENCE defense_fights_id_seq TO olympus;
COMMIT;
