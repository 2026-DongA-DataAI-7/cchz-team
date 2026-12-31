-- Apply once to a verified 4.9.6 schema. Never run after a fresh 4.9.14 installation. Adds two empty tables and changes no existing table.
-- 회원이 연 나들이 지도 조각 / member_area
CREATE TABLE `member_area` (
  `member_id` BIGINT UNSIGNED NOT NULL,
  `area_key` VARCHAR(20) NOT NULL,
  `open_method` VARCHAR(10) NOT NULL,
  `opened_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`member_id`, `area_key`),
  CONSTRAINT `fk_member_area_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_member_area_1` CHECK (open_method IN ('preview','stay'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 나들이 지도 조각을 담고 지운 기록 / member_area_log
CREATE TABLE `member_area_log` (
  `log_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `area_key` VARCHAR(20) NOT NULL,
  `action` VARCHAR(10) NOT NULL,
  `open_method` VARCHAR(10) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`log_id`),
  KEY `ix_member_area_log_1` (`member_id`, `log_id`),
  CONSTRAINT `fk_member_area_log_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_member_area_log_1` CHECK (action IN ('open','clear')),
  CONSTRAINT `ck_member_area_log_2` CHECK (open_method IN ('preview','stay'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
