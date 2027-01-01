BEGIN;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS image bytea;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS image_version bigint NOT NULL DEFAULT 0;
ALTER TABLE guild_events ADD COLUMN IF NOT EXISTS discord_channel_id text;
UPDATE guild_events SET discord_channel_id='1549219214730993674'
 WHERE discord_message_id IS NOT NULL AND discord_channel_id IS NULL;
COMMIT;
