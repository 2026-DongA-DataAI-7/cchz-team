-- Apply once to a verified 4.9.5 schema. Never run after a fresh 4.9.6 installation.
-- Every member starts with personalization off, because no consent version or time is known for them.
-- Activity records, tags, favorites and stored weekly statistics are not touched.
ALTER TABLE `member`
  ALTER COLUMN `interest_enabled` SET DEFAULT FALSE,
  ADD COLUMN `interest_version` SMALLINT UNSIGNED NULL AFTER `interest_enabled`,
  ADD COLUMN `interest_consented_at` DATETIME(3) NULL AFTER `interest_version`;
UPDATE `member` SET `interest_enabled` = 0, `updated_at` = `updated_at`
WHERE `member_id` > 0 AND `interest_enabled` = 1;
ALTER TABLE `member`
  ADD CONSTRAINT `ck_member_5` CHECK (interest_enabled = 0 OR (interest_version IS NOT NULL AND interest_consented_at IS NOT NULL));
