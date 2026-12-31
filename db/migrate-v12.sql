BEGIN;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS guild text CHECK (guild IN ('Olympus','Olympus Academy','none'));
CREATE UNIQUE INDEX IF NOT EXISTS characters_name_unique_ci ON characters (lower(btrim(name)));
COMMIT;
