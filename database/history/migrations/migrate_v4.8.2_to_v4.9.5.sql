-- Apply once to a verified 4.8.2 schema. Never run after a fresh 4.9.5 installation.
CREATE TABLE `content_activity_stats` (
  `content_id` BIGINT UNSIGNED NOT NULL,
  `period_start` DATE NOT NULL,
  `event_type` VARCHAR(30) NOT NULL,
  `event_count` INT UNSIGNED NOT NULL,
  `member_count` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`content_id`, `period_start`, `event_type`),
  CONSTRAINT `fk_content_activity_stats_1` FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `ck_content_activity_stats_1` CHECK (WEEKDAY(period_start) = 0),
  CONSTRAINT `ck_content_activity_stats_2` CHECK (member_count >= 5 AND event_count >= member_count),
  CONSTRAINT `ck_content_activity_stats_3` CHECK (event_type IN ('view','click','favorite','unfavorite','plan_add','confirmed','cancelled','not_interested'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
