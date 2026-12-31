-- Apply once to a verified 4.9.14 schema. Never run after a fresh 4.9.15 installation. Adds one empty table and changes no existing table.
-- 축제·공연의 기간 / content_event
CREATE TABLE `content_event` (
  `event_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `event_kind` VARCHAR(10) NOT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `yearly_yn` CHAR(1) NOT NULL DEFAULT 'N',
  `always_yn` CHAR(1) NOT NULL DEFAULT 'N',
  `closed_on` DATE NULL,
  `notice_days` SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  PRIMARY KEY (`event_id`),
  UNIQUE KEY `uq_content_event_1` (`content_id`, (IFNULL(`start_date`, DATE '1000-01-01'))),
  CONSTRAINT `fk_content_event_1`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `ck_content_event_1` CHECK (event_kind IN ('축제','공연','이벤트')),
  CONSTRAINT `ck_content_event_2` CHECK ((start_date IS NULL AND end_date IS NULL) OR (start_date IS NOT NULL AND end_date IS NOT NULL AND end_date >= start_date)),
  CONSTRAINT `ck_content_event_3` CHECK (yearly_yn = 'N' OR (yearly_yn = 'Y' AND start_date IS NOT NULL AND end_date < start_date + INTERVAL 1 YEAR)),
  CONSTRAINT `ck_content_event_4` CHECK (always_yn = 'N' OR (always_yn = 'Y' AND start_date IS NULL)),
  CONSTRAINT `ck_content_event_5` CHECK (closed_on IS NULL OR start_date IS NOT NULL OR always_yn = 'Y'),
  CONSTRAINT `ck_content_event_6` CHECK (notice_days <= 365)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
