-- Apply to a verified 4.9.15 schema. Never run after a fresh 5.0.0 installation. Adds two empty tables and changes no existing table.
-- 중간에 멈췄으면 이 파일을 처음부터 다시 실행한다. 이미 만든 표는 그대로 두고 없는 표만 만든다. 마지막 결과가 OK여야 끝난 것이다.
-- 전용 표가 없는 정보 / app_record
CREATE TABLE IF NOT EXISTS `app_record` (
  `record_kind` VARCHAR(40) NOT NULL,
  `record_key` VARCHAR(190) COLLATE utf8mb4_bin NOT NULL,
  `record_data` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`record_kind`, `record_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
-- 올린 사진 / app_photo
CREATE TABLE IF NOT EXISTS `app_photo` (
  `photo_hash` CHAR(64) NOT NULL,
  `photo_data` MEDIUMBLOB NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`photo_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
-- 확인. 이름만 같고 구조가 다른 표가 있으면 CHECK다. 그때는 서버를 켜지 말고 그 표를 어디서 만들었는지부터 확인한다.
SELECT IF(COUNT(*) = 7 AND SUM(CONCAT(TABLE_NAME, '.', COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IS_NULLABLE, ' ', COLUMN_KEY, ' ', IFNULL(COLLATION_NAME, '')) IN (
  'app_record.record_kind varchar(40) NO PRI utf8mb4_0900_ai_ci', 'app_record.record_key varchar(190) NO PRI utf8mb4_bin', 'app_record.record_data json NO  ', 'app_record.updated_at datetime(3) NO  ',
  'app_photo.photo_hash char(64) NO PRI utf8mb4_0900_ai_ci', 'app_photo.photo_data mediumblob NO  ', 'app_photo.created_at datetime(3) NO  ')) = 7, 'OK', 'CHECK') AS migration
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('app_record', 'app_photo');
