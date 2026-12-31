BEGIN;
ALTER TABLE defense_fights ADD COLUMN IF NOT EXISTS image bytea;
ALTER TABLE defense_fights ADD COLUMN IF NOT EXISTS image_mime text;
COMMIT;
