-- Nadeuri v5.0.0 | Fresh installation | 2026-12-29
-- MySQL 8.0.16+ (enforced CHECK), InnoDB. Review and test in a NEW empty schema.
-- NOT a migration. Do NOT apply to existing nadeuri database or start the old API with it.
-- Select an empty test schema yourself before running; no DROP/ALTER/USE statements.
-- DATETIME(3) values represent UTC; configure connection time_zone = '+00:00'.
SET time_zone = '+00:00';
-- 회원정보 / `member`
CREATE TABLE `member` (
  `member_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `login_id` VARCHAR(50) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `password_salt` VARCHAR(64) NOT NULL,
  `email` VARCHAR(254) NULL,
  `email_verified_at` DATETIME(3) NULL,
  `nickname` VARCHAR(30) NOT NULL,
  `nickname_code` CHAR(4) NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'member',
  `account_status` VARCHAR(20) NOT NULL DEFAULT 'pending',
  `profile_image_ref` VARCHAR(500) NULL,
  `avatar_type` VARCHAR(10) NOT NULL DEFAULT 'neutral',
  `interest_enabled` BOOLEAN NOT NULL DEFAULT FALSE,
  `interest_version` SMALLINT UNSIGNED NULL,
  `interest_consented_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `last_login_at` DATETIME(3) NULL,
  `phone_verified` BOOLEAN NOT NULL DEFAULT FALSE,
  `phone_verified_at` DATETIME(3) NULL,
  `phone_provider` VARCHAR(24) NULL,
  `phone_masked` VARCHAR(20) NULL,
  `phone_hash` CHAR(64) CHARACTER SET ascii NULL,
  `active_phone_hash` CHAR(64) GENERATED ALWAYS AS
 (IF(phone_verified AND account_status IN ('active','pending','review'), phone_hash, NULL)) STORED,
  PRIMARY KEY (`member_id`),
  UNIQUE KEY `uq_member_1` (`service_id`),
  UNIQUE KEY `uq_member_2` (`login_id`),
  UNIQUE KEY `uq_member_3` (`email`),
  UNIQUE KEY `uq_member_4` (`nickname`, `nickname_code`),
  UNIQUE KEY `uq_active_phone` (`active_phone_hash`),
  CONSTRAINT `ck_member_1` CHECK (role IN ('member','partner','admin','root')),
  CONSTRAINT `ck_member_2` CHECK (account_status IN ('pending','review','active','rejected','withdrawn')),
  CONSTRAINT `ck_member_3` CHECK (avatar_type IN ('neutral','blue','pink')),
  CONSTRAINT `ck_member_4` CHECK (interest_enabled IN (0,1)),
  CONSTRAINT `ck_member_5` CHECK (interest_enabled = 0 OR (interest_version IS NOT NULL AND interest_consented_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 회원 약관 동의 이력 / member_consent
CREATE TABLE `member_consent` (
  `consent_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `version` VARCHAR(50) NOT NULL,
  `terms_yn` BOOLEAN NULL,
  `privacy_yn` BOOLEAN NULL,
  `marketing_yn` BOOLEAN NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`consent_id`),
  KEY `ix_member_consent_1` (`member_id`, `created_at`),
  CONSTRAINT `fk_member_consent_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_member_consent_1` CHECK (terms_yn IN (0,1)),
  CONSTRAINT `ck_member_consent_2` CHECK (privacy_yn IN (0,1)),
  CONSTRAINT `ck_member_consent_3` CHECK (marketing_yn IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 사업자 정보 / business
CREATE TABLE `business` (
  `business_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `registration_no` CHAR(10) NOT NULL,
  `company_name` VARCHAR(160) NOT NULL,
  `representative` VARCHAR(160) NOT NULL,
  `opened_on` DATE NOT NULL,
  `address` VARCHAR(255) NOT NULL,
  `sector` VARCHAR(160) NOT NULL,
  `verification_data` JSON NULL,
  `rejection_reason` VARCHAR(400) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` DATETIME(3) NULL,
  `reviewer_id` BIGINT UNSIGNED NULL,
  PRIMARY KEY (`business_id`),
  UNIQUE KEY `uq_business_1` (`member_id`),
  UNIQUE KEY `uq_business_2` (`registration_no`),
  CONSTRAINT `fk_business_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_business_2`
    FOREIGN KEY (`reviewer_id`) REFERENCES `member` (`member_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 콘텐츠 분류 / category
CREATE TABLE `category` (
  `category_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `category_name` VARCHAR(50) NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`category_id`),
  UNIQUE KEY `uq_category_1` (`category_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 데이터 출처 / source
CREATE TABLE `source` (
  `source_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `source_code` VARCHAR(80) NOT NULL,
  `source_name` VARCHAR(150) NOT NULL,
  `source_url` VARCHAR(500) NULL,
  `usage_terms` TEXT NULL,
  PRIMARY KEY (`source_id`),
  UNIQUE KEY `uq_source_1` (`source_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 행정구역 / region
CREATE TABLE `region` (
  `region_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `parent_region_id` BIGINT UNSIGNED NULL,
  `region_name` VARCHAR(100) NOT NULL,
  `abbr` VARCHAR(50) NOT NULL,
  `aliases` JSON NULL,
  PRIMARY KEY (`region_id`),
  UNIQUE KEY `uq_region_1` (`service_id`),
  CONSTRAINT `fk_region_1`
    FOREIGN KEY (`parent_region_id`) REFERENCES `region` (`region_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 전통문화 콘텐츠 / content
CREATE TABLE `content` (
  `content_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `category_id` BIGINT UNSIGNED NOT NULL,
  `source_id` BIGINT UNSIGNED NULL,
  `source_record_id` VARCHAR(150) NULL,
  `business_id` BIGINT UNSIGNED NULL,
  `content_name` VARCHAR(200) NOT NULL,
  `original_category` VARCHAR(50) NOT NULL,
  `subcategory` VARCHAR(50) NULL,
  `region_id` BIGINT UNSIGNED NULL,
  `region_text` VARCHAR(100) NULL,
  `address` VARCHAR(255) NULL,
  `latitude` DECIMAL(9,6) NULL,
  `longitude` DECIMAL(9,6) NULL,
  `description` MEDIUMTEXT NULL,
  `source_url` VARCHAR(500) NULL,
  `publication_status` VARCHAR(20) NOT NULL DEFAULT 'draft',
  `operating_status` VARCHAR(20) NOT NULL DEFAULT 'unknown',
  `recommend_yn` CHAR(1) NOT NULL DEFAULT 'N',
  `is_demo` BOOLEAN NOT NULL DEFAULT FALSE,
  `checked_at` DATE NULL,
  `duplicate_of` BIGINT UNSIGNED NULL,
  PRIMARY KEY (`content_id`),
  UNIQUE KEY `uq_content_1` (`service_id`),
  UNIQUE KEY `uq_content_2` (`source_id`, `source_record_id`),
  UNIQUE KEY `uq_content_3` (`business_id`),
  KEY ix_geo (latitude, longitude),
  CHECK (latitude IS NULL OR latitude <> 0 OR longitude <> 0),
  KEY `ix_content_category_subcategory` (`category_id`, `subcategory`),
  KEY `ix_content_1` (`region_id`, `category_id`, `publication_status`),
  CONSTRAINT `fk_content_1`
    FOREIGN KEY (`category_id`) REFERENCES `category` (`category_id`),
  CONSTRAINT `fk_content_2`
    FOREIGN KEY (`source_id`) REFERENCES `source` (`source_id`),
  CONSTRAINT `fk_content_3`
    FOREIGN KEY (`business_id`) REFERENCES `business` (`business_id`),
  CONSTRAINT `fk_content_4`
    FOREIGN KEY (`region_id`) REFERENCES `region` (`region_id`),
  CONSTRAINT `fk_content_5`
    FOREIGN KEY (`duplicate_of`) REFERENCES `content` (`content_id`),
  CONSTRAINT `ck_content_1` CHECK (publication_status IN ('draft','public','suspended')),
  CONSTRAINT `ck_content_2` CHECK (operating_status IN ('open','temporary_closed','closed','unknown')),
  CONSTRAINT `ck_content_3` CHECK (recommend_yn IN ('Y','N')),
  CONSTRAINT `ck_content_4` CHECK (is_demo IN (0,1)),
  CONSTRAINT `ck_content_5` CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 콘텐츠 상세정보 / content_detail
CREATE TABLE `content_detail` (
  `content_id` BIGINT UNSIGNED NOT NULL,
  `walk_in` BOOLEAN NULL,
  `reservation_visit` BOOLEAN NULL,
  `selection_year` SMALLINT UNSIGNED NULL,
  CHECK (walk_in IN (0,1) AND reservation_visit IN (0,1)),
  `opening_hours` VARCHAR(255) NULL,
  `closed_days` VARCHAR(255) NULL,
  `price_info` VARCHAR(255) NULL,
  `display_price_krw` BIGINT UNSIGNED NULL,
  `phone` VARCHAR(50) NULL,
  `reservation_info` VARCHAR(255) NULL,
  `website_url` VARCHAR(500) NULL,
  `extra_detail` JSON NULL,
  PRIMARY KEY (`content_id`),
  CONSTRAINT `fk_content_detail_1`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 콘텐츠 이미지 / content_image
CREATE TABLE `content_image` (
  `image_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `image_ref` VARCHAR(500) NOT NULL,
  `image_source` VARCHAR(200) NULL,
  `rights` VARCHAR(200) NULL,
  `is_reference` BOOLEAN NOT NULL DEFAULT FALSE,
  `sort_order` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`image_id`),
  UNIQUE KEY `uq_content_image_1` (`content_id`, `sort_order`),
  CONSTRAINT `fk_content_image_1`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `ck_content_image_1` CHECK (is_reference IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 입점 콘텐츠 검토본 / content_revision
CREATE TABLE `content_revision` (
  `revision_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `business_id` BIGINT UNSIGNED NOT NULL,
  `content_id` BIGINT UNSIGNED NULL,
  `payload` JSON NOT NULL,
  `review_status` VARCHAR(20) NOT NULL,
  `reviewer_id` BIGINT UNSIGNED NULL,
  `review_reason` VARCHAR(400) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` DATETIME(3) NULL,
  PRIMARY KEY (`revision_id`),
  UNIQUE KEY `uq_content_revision_1` (`service_id`),
  KEY `ix_content_revision_1` (`business_id`, `review_status`),
  CONSTRAINT `fk_content_revision_1`
    FOREIGN KEY (`business_id`) REFERENCES `business` (`business_id`),
  CONSTRAINT `fk_content_revision_2`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `fk_content_revision_3`
    FOREIGN KEY (`reviewer_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_content_revision_1` CHECK (review_status IN ('draft','pending','approved','rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 콘텐츠 세부 항목 / content_item
CREATE TABLE `content_item` (
  `item_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `item_type` VARCHAR(20) NOT NULL,
  `title` VARCHAR(100) NOT NULL,
  `description` MEDIUMTEXT NULL,
  `price_krw` BIGINT UNSIGNED NULL,
  `extra_detail` JSON NULL,
  `stock_info` DECIMAL(12,2) NULL,
  `duration_minutes` SMALLINT UNSIGNED NULL,
  `image_ref` VARCHAR(500) NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`item_id`),
  UNIQUE KEY `uq_content_item_1` (`content_id`, `sort_order`),
  CONSTRAINT `fk_content_item_1`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `ck_content_item_1` CHECK (item_type IN ('experience','product','room','menu','event')),
  CONSTRAINT `ck_content_item_2` CHECK (duration_minutes IS NULL OR duration_minutes <= 1440),
  CONSTRAINT `ck_content_item_3` CHECK (stock_info IS NULL OR stock_info >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 관리 작업 이력 / audit_log
CREATE TABLE `audit_log` (
  `audit_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_id` BIGINT UNSIGNED NULL,
  `action` VARCHAR(100) NOT NULL,
  `target_type` VARCHAR(50) NOT NULL,
  `target_ref` VARCHAR(200) NULL,
  `reason` TEXT NULL,
  `change_data` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `before_price` BIGINT UNSIGNED NULL,
  `after_price` BIGINT UNSIGNED NULL,
  PRIMARY KEY (`audit_id`),
  KEY `ix_audit_log_1` (`target_type`, `target_ref`, `created_at`),
  CONSTRAINT `fk_audit_log_1`
    FOREIGN KEY (`actor_id`) REFERENCES `member` (`member_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 태그 그룹 / tag_group
CREATE TABLE `tag_group` (
  `group_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `normalized_name` VARCHAR(120) NOT NULL,
  PRIMARY KEY (`group_id`),
  UNIQUE KEY `uq_tag_group_1` (`normalized_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 통합 태그 / tag
CREATE TABLE `tag` (
  `tag_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tag_name` VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_tag_name (tag_name),
  `use_yn` CHAR(1) NOT NULL DEFAULT 'Y',
  PRIMARY KEY (`tag_id`),
  CHECK (CHAR_LENGTH(TRIM(tag_name)) > 0),
  CONSTRAINT `ck_tag_1` CHECK (use_yn IN ('Y','N'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 태그 표기·동의어·번역 / tag_term
CREATE TABLE `tag_term` (
  `term_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tag_id` BIGINT UNSIGNED NOT NULL,
  `term_text` VARCHAR(120) NOT NULL,
  `normalized_term` VARCHAR(160) COLLATE utf8mb4_bin NOT NULL,
  `term_type` VARCHAR(20) NOT NULL,
  `language_code` VARCHAR(10) NULL,
  PRIMARY KEY (`term_id`),
  UNIQUE KEY `uq_tag_term_1` (`normalized_term`),
  CONSTRAINT `fk_tag_term_1`
    FOREIGN KEY (`tag_id`) REFERENCES `tag` (`tag_id`),
  CONSTRAINT `ck_tag_term_1` CHECK (term_type IN ('canonical','alias','translation'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 태그 그룹 연결 / tag_group_mapping
CREATE TABLE `tag_group_mapping` (
  `tag_id` BIGINT UNSIGNED NOT NULL,
  `group_id` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`tag_id`, `group_id`),
  CONSTRAINT `fk_tag_group_mapping_1`
    FOREIGN KEY (`tag_id`) REFERENCES `tag` (`tag_id`),
  CONSTRAINT `fk_tag_group_mapping_2`
    FOREIGN KEY (`group_id`) REFERENCES `tag_group` (`group_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 연관 태그 / tag_relation
CREATE TABLE `tag_relation` (
  `from_tag_id` BIGINT UNSIGNED NOT NULL,
  `to_tag_id` BIGINT UNSIGNED NOT NULL,
  `relation_type` VARCHAR(30) NOT NULL,
  PRIMARY KEY (`from_tag_id`, `to_tag_id`, `relation_type`),
  CONSTRAINT `fk_tag_relation_1`
    FOREIGN KEY (`from_tag_id`) REFERENCES `tag` (`tag_id`),
  CONSTRAINT `fk_tag_relation_2`
    FOREIGN KEY (`to_tag_id`) REFERENCES `tag` (`tag_id`),
  CONSTRAINT `ck_tag_relation_1` CHECK (from_tag_id <> to_tag_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 콘텐츠 태그 / content_tag
CREATE TABLE `content_tag` (
  `content_id` BIGINT UNSIGNED NOT NULL,
  `tag_id` BIGINT UNSIGNED NOT NULL,
  `frequency` INT UNSIGNED NULL,
  `is_original` BOOLEAN NOT NULL DEFAULT FALSE,
  `is_assigned` BOOLEAN NOT NULL DEFAULT FALSE,
  `is_detached` BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (`content_id`, `tag_id`),
  CONSTRAINT `fk_content_tag_1`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `fk_content_tag_2`
    FOREIGN KEY (`tag_id`) REFERENCES `tag` (`tag_id`),
  CONSTRAINT `ck_content_tag_1` CHECK (is_original IN (0,1)),
  CONSTRAINT `ck_content_tag_2` CHECK (is_assigned IN (0,1)),
  CONSTRAINT `ck_content_tag_3` CHECK (is_detached IN (0,1)),
  CONSTRAINT `ck_content_tag_4` CHECK (is_original = 1 OR is_assigned = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 회원 관심정보 / member_interest
CREATE TABLE `member_interest` (
  `member_id` BIGINT UNSIGNED NOT NULL,
  `tag_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`member_id`, `tag_id`),
  CONSTRAINT `fk_member_interest_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_member_interest_2`
    FOREIGN KEY (`tag_id`) REFERENCES `tag` (`tag_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 찜한 콘텐츠 / favorite
CREATE TABLE `favorite` (
  `member_id` BIGINT UNSIGNED NOT NULL,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`member_id`, `content_id`),
  KEY `ix_favorite_1` (`member_id`, `created_at`),
  CONSTRAINT `fk_favorite_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_favorite_2`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- AI 추천 질문 / assistant_question
CREATE TABLE `assistant_question` (
  `question_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `language_code` CHAR(2) NOT NULL,
  `category_name` VARCHAR(50) NOT NULL,
  `question_text` VARCHAR(200) NOT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`question_id`),
  UNIQUE KEY `uq_assistant_question_1` (`service_id`),
  CONSTRAINT `ck_assistant_question_1` CHECK (language_code IN ('ko','en','ja')),
  CONSTRAINT `ck_assistant_question_2` CHECK (is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 체험 예약 설정 / booking_offer
CREATE TABLE `booking_offer` (
  `offer_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `booking_type` VARCHAR(20) NOT NULL,
  `capacity` SMALLINT UNSIGNED NOT NULL,
  `unit_price_krw` BIGINT UNSIGNED NOT NULL,
  `min_minutes` SMALLINT UNSIGNED NOT NULL,
  `max_minutes` SMALLINT UNSIGNED NOT NULL,
  `prep_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `open_time` TIME NOT NULL,
  `close_time` TIME NOT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (`offer_id`),
  UNIQUE KEY `uq_booking_offer_1` (`content_id`),
  CONSTRAINT `fk_booking_offer_1`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `ck_booking_offer_1` CHECK (booking_type IN ('person','exclusive')),
  CONSTRAINT `ck_booking_offer_2` CHECK (capacity > 0),
  CONSTRAINT `ck_booking_offer_3` CHECK (unit_price_krw > 0),
  CONSTRAINT `ck_booking_offer_4` CHECK (min_minutes BETWEEN 1 AND 1440),
  CONSTRAINT `ck_booking_offer_5` CHECK (max_minutes BETWEEN min_minutes AND 1440),
  CONSTRAINT `ck_booking_offer_6` CHECK (prep_minutes <= 1440),
  CONSTRAINT `ck_booking_offer_7` CHECK (close_time > open_time),
  CONSTRAINT `ck_booking_offer_8` CHECK (is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 예약 기본 회차 / offer_time
CREATE TABLE `offer_time` (
  `offer_id` BIGINT UNSIGNED NOT NULL,
  `start_time` TIME NOT NULL,
  PRIMARY KEY (`offer_id`, `start_time`),
  CONSTRAINT `fk_offer_time_1`
    FOREIGN KEY (`offer_id`) REFERENCES `booking_offer` (`offer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 날짜별 예약 회차 / reservation_slot
CREATE TABLE `reservation_slot` (
  `slot_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `offer_id` BIGINT UNSIGNED NOT NULL,
  `starts_at` DATETIME(3) NOT NULL,
  `capacity` SMALLINT UNSIGNED NOT NULL,
  `blocked_units` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`slot_id`),
  UNIQUE KEY `uq_reservation_slot_1` (`offer_id`, `starts_at`),
  CONSTRAINT `fk_reservation_slot_1`
    FOREIGN KEY (`offer_id`) REFERENCES `booking_offer` (`offer_id`),
  CONSTRAINT `ck_reservation_slot_1` CHECK (capacity > 0),
  CONSTRAINT `ck_reservation_slot_2` CHECK (blocked_units <= capacity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 비회원 예약 연락처 / guest_contact
CREATE TABLE `guest_contact` (
  `guest_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email_ciphertext` VARBINARY(1024) NOT NULL,
  `email_lookup_hmac` BINARY(32) NOT NULL,
  `verified_at` DATETIME(3) NOT NULL,
  `is_demo` BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (`guest_id`),
  UNIQUE KEY `uq_guest_contact_1` (`email_lookup_hmac`, `is_demo`),
  CONSTRAINT `ck_guest_contact_1` CHECK (is_demo IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 예약 주체 / booking_owner
CREATE TABLE `booking_owner` (
  `owner_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `member_id` BIGINT UNSIGNED NULL,
  `guest_id` BIGINT UNSIGNED NULL,
  PRIMARY KEY (`owner_id`),
  UNIQUE KEY `uq_booking_owner_1` (`member_id`),
  UNIQUE KEY `uq_booking_owner_2` (`guest_id`),
  CONSTRAINT `fk_booking_owner_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_booking_owner_2`
    FOREIGN KEY (`guest_id`) REFERENCES `guest_contact` (`guest_id`),
  CONSTRAINT `ck_booking_owner_1` CHECK ((member_id IS NOT NULL AND guest_id IS NULL) OR (member_id IS NULL AND guest_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 예약 결제 대기 / reservation_hold
CREATE TABLE `reservation_hold` (
  `hold_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `owner_id` BIGINT UNSIGNED NOT NULL,
  `slot_id` BIGINT UNSIGNED NOT NULL,
  `request_id` VARCHAR(100) NOT NULL,
  `quantity` SMALLINT UNSIGNED NOT NULL,
  `reserved_units` SMALLINT UNSIGNED NOT NULL,
  `booking_type` VARCHAR(20) NOT NULL,
  `unit_price_krw` BIGINT UNSIGNED NOT NULL,
  `amount_krw` BIGINT UNSIGNED NOT NULL,
  `name_snapshot` VARCHAR(200) NOT NULL,
  `min_minutes` SMALLINT UNSIGNED NOT NULL,
  `max_minutes` SMALLINT UNSIGNED NOT NULL,
  `prep_minutes` SMALLINT UNSIGNED NOT NULL,
  `policy_snapshot` VARCHAR(500) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `state` VARCHAR(20) NOT NULL,
  `active_guard` TINYINT GENERATED ALWAYS AS (CASE WHEN state IN ('held','consumed') THEN 1 ELSE NULL END) STORED,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`hold_id`),
  UNIQUE KEY `uq_reservation_hold_1` (`service_id`),
  UNIQUE KEY `uq_reservation_hold_2` (`owner_id`, `request_id`),
  UNIQUE KEY `uq_reservation_hold_3` (`owner_id`, `slot_id`, `active_guard`),
  KEY `ix_reservation_hold_1` (`slot_id`, `state`, `expires_at`),
  CONSTRAINT `fk_reservation_hold_1`
    FOREIGN KEY (`owner_id`) REFERENCES `booking_owner` (`owner_id`),
  CONSTRAINT `fk_reservation_hold_2`
    FOREIGN KEY (`slot_id`) REFERENCES `reservation_slot` (`slot_id`),
  CONSTRAINT `ck_reservation_hold_1` CHECK (state IN ('held','consumed','released','expired','cancelled')),
  CONSTRAINT `ck_reservation_hold_2` CHECK (booking_type IN ('person','exclusive')),
  CONSTRAINT `ck_reservation_hold_3` CHECK (quantity BETWEEN 1 AND 100),
  CONSTRAINT `ck_reservation_hold_4` CHECK (reserved_units >= quantity),
  CONSTRAINT `ck_reservation_hold_5` CHECK (unit_price_krw > 0),
  CONSTRAINT `ck_reservation_hold_6` CHECK (amount_krw = unit_price_krw * CASE WHEN booking_type = 'exclusive' THEN 1 ELSE quantity END),
  CONSTRAINT `ck_reservation_hold_7` CHECK (min_minutes BETWEEN 1 AND 1440),
  CONSTRAINT `ck_reservation_hold_8` CHECK (max_minutes BETWEEN min_minutes AND 1440),
  CONSTRAINT `ck_reservation_hold_9` CHECK (prep_minutes <= 1440)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 예약 정보 / reservation
CREATE TABLE `reservation` (
  `reservation_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `hold_id` BIGINT UNSIGNED NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'confirmed',
  `payment_service_id` VARCHAR(100) NOT NULL,
  `payment_status` VARCHAR(20) NOT NULL DEFAULT 'paid_demo',
  `refunded_krw` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cancel_reason` VARCHAR(200) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`reservation_id`),
  UNIQUE KEY `uq_reservation_1` (`service_id`),
  UNIQUE KEY `uq_reservation_2` (`hold_id`),
  UNIQUE KEY `uq_reservation_3` (`payment_service_id`),
  CONSTRAINT `fk_reservation_1`
    FOREIGN KEY (`hold_id`) REFERENCES `reservation_hold` (`hold_id`),
  CONSTRAINT `ck_reservation_1` CHECK (status IN ('confirmed','completed','cancelled','no_show')),
  CONSTRAINT `ck_reservation_2` CHECK (payment_status IN ('paid_demo','refunded_demo')),
  CONSTRAINT `ck_reservation_3` CHECK ((status = 'cancelled' AND payment_status = 'refunded_demo') OR (status <> 'cancelled' AND payment_status = 'paid_demo' AND refunded_krw = 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 예약 상태 변경 이력 / reservation_history
CREATE TABLE `reservation_history` (
  `history_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `reservation_id` BIGINT UNSIGNED NOT NULL,
  `status` VARCHAR(20) NOT NULL,
  `actor_id` BIGINT UNSIGNED NULL,
  `reason` VARCHAR(200) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`history_id`),
  KEY `ix_reservation_history_1` (`reservation_id`, `created_at`),
  CONSTRAINT `fk_reservation_history_1`
    FOREIGN KEY (`reservation_id`) REFERENCES `reservation` (`reservation_id`),
  CONSTRAINT `fk_reservation_history_2`
    FOREIGN KEY (`actor_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_reservation_history_1` CHECK (status IN ('confirmed','completed','cancelled','no_show'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 리뷰 / review
CREATE TABLE `review` (
  `review_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `reservation_id` BIGINT UNSIGNED NULL,
  `general_guard` TINYINT GENERATED ALWAYS AS (CASE WHEN reservation_id IS NULL THEN 1 ELSE NULL END) STORED,
  `score` DECIMAL(2,1) NOT NULL,
  `review_text` VARCHAR(800) NOT NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  `hidden_reason` VARCHAR(200) NULL,
  `reply_text` VARCHAR(800) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`review_id`),
  UNIQUE KEY `uq_review_1` (`service_id`),
  UNIQUE KEY `uq_review_2` (`reservation_id`),
  UNIQUE KEY `uq_review_3` (`member_id`, `content_id`, `general_guard`),
  KEY `ix_review_1` (`content_id`, `is_hidden`, `created_at`),
  CONSTRAINT `fk_review_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_review_2`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `fk_review_3`
    FOREIGN KEY (`reservation_id`) REFERENCES `reservation` (`reservation_id`),
  CONSTRAINT `ck_review_half` CHECK (score BETWEEN 0.5 AND 5 AND MOD(score * 2, 1) = 0),
  CONSTRAINT `ck_review_2` CHECK (is_hidden IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 리뷰 이미지 / review_image
CREATE TABLE `review_image` (
  `review_image_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `review_id` BIGINT UNSIGNED NOT NULL,
  `image_ref` VARCHAR(500) NOT NULL,
  `sort_order` TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (`review_image_id`),
  UNIQUE KEY `uq_review_image_1` (`review_id`, `sort_order`),
  CONSTRAINT `fk_review_image_1`
    FOREIGN KEY (`review_id`) REFERENCES `review` (`review_id`),
  CONSTRAINT `ck_review_image_1` CHECK (sort_order BETWEEN 0 AND 4)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 리뷰 신고 / review_report
CREATE TABLE `review_report` (
  `report_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `review_id` BIGINT UNSIGNED NOT NULL,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `reason` VARCHAR(200) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`report_id`),
  UNIQUE KEY `uq_review_report_1` (`review_id`, `member_id`),
  CONSTRAINT `fk_review_report_1`
    FOREIGN KEY (`review_id`) REFERENCES `review` (`review_id`),
  CONSTRAINT `fk_review_report_2`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 여행 일정 / travel_plan
CREATE TABLE `travel_plan` (
  `plan_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `service_id` VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_plan_service (service_id),
  `mode` VARCHAR(16) NOT NULL DEFAULT 'car',
  `nights` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  CHECK (mode IN ('car','walk','publictraffic','bicycle')),
  `plan_name` VARCHAR(50) NOT NULL,
  `region_id` BIGINT UNSIGNED NULL,
  `start_date` DATE NULL,
  `plan_length` VARCHAR(20) NOT NULL,
  `party_size` SMALLINT UNSIGNED NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`plan_id`),
  UNIQUE KEY `uq_travel_plan_1` (`member_id`, `plan_name`),
  CONSTRAINT `fk_travel_plan_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_travel_plan_2`
    FOREIGN KEY (`region_id`) REFERENCES `region` (`region_id`),
  CONSTRAINT `ck_travel_plan_1` CHECK ((plan_length IN ('half_day','day') AND nights=0) OR (plan_length='overnight' AND nights BETWEEN 1 AND 30)),
  CONSTRAINT `ck_travel_plan_2` CHECK (party_size > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 여행 일정 상세 / travel_plan_item
CREATE TABLE `travel_plan_item` (
  `plan_item_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `plan_id` BIGINT UNSIGNED NOT NULL,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `reservation_id` BIGINT UNSIGNED NULL,
  `day_no` TINYINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  `visit_time` TIME NULL,
  `stay_minutes` SMALLINT UNSIGNED NULL,
  CHECK (stay_minutes BETWEEN 1 AND 1440),
  PRIMARY KEY (`plan_item_id`),
  UNIQUE KEY `uq_travel_plan_item_1` (`plan_id`, `day_no`, `sort_order`),
  CONSTRAINT `fk_travel_plan_item_1`
    FOREIGN KEY (`plan_id`) REFERENCES `travel_plan` (`plan_id`),
  CONSTRAINT `fk_travel_plan_item_2`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `fk_travel_plan_item_3`
    FOREIGN KEY (`reservation_id`) REFERENCES `reservation` (`reservation_id`),
  CONSTRAINT `ck_travel_plan_item_1` CHECK (day_no BETWEEN 1 AND 31)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 추천 피드백 / recommendation_feedback
CREATE TABLE `recommendation_feedback` (
  `member_id` BIGINT UNSIGNED NOT NULL,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `feedback_type` VARCHAR(20) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`member_id`, `content_id`),
  CONSTRAINT `fk_recommendation_feedback_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_recommendation_feedback_2`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `ck_recommendation_feedback_1` CHECK (feedback_type IN ('hide','like','dislike'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 고객 문의 / inquiry
CREATE TABLE `inquiry` (
  `inquiry_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `content_id` BIGINT UNSIGNED NULL,
  `inquiry_type` VARCHAR(20) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'received',
  `inquiry_text` VARCHAR(800) NOT NULL,
  `answer_text` VARCHAR(800) NULL,
  `answerer_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `answered_at` DATETIME(3) NULL,
  PRIMARY KEY (`inquiry_id`),
  UNIQUE KEY `uq_inquiry_1` (`service_id`),
  CONSTRAINT `fk_inquiry_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `fk_inquiry_2`
    FOREIGN KEY (`content_id`) REFERENCES `content` (`content_id`),
  CONSTRAINT `fk_inquiry_3`
    FOREIGN KEY (`answerer_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_inquiry_1` CHECK (inquiry_type IN ('service','correction')),
  CONSTRAINT `ck_inquiry_2` CHECK (status IN ('received','answered')),
  CONSTRAINT `ck_inquiry_3` CHECK ((status = 'received' AND answer_text IS NULL AND answered_at IS NULL) OR (status = 'answered' AND answer_text IS NOT NULL AND answered_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 알림 수신 설정 / notification_setting
CREATE TABLE `notification_setting` (
  `member_id` BIGINT UNSIGNED NOT NULL,
  `notification_type` VARCHAR(20) NOT NULL,
  `enabled` BOOLEAN NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`member_id`, `notification_type`),
  CONSTRAINT `fk_notification_setting_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_notification_setting_order` CHECK (notification_type IN ('all','booking','cancel','reply','review','schedule','pending','approval','report','inquiry','promo','recommend','order')),
  CONSTRAINT `ck_notification_setting_2` CHECK (enabled IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 알림 이벤트 / notification
CREATE TABLE `notification` (
  `notification_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NULL,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `notification_type` VARCHAR(20) NOT NULL,
  `event_key_hash` BINARY(32) NOT NULL,
  `event_key` TEXT NOT NULL,
  `message` TEXT NULL,
  `target_data` JSON NULL,
  `is_suppressed` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `read_at` DATETIME(3) NULL,
  PRIMARY KEY (`notification_id`),
  UNIQUE KEY `uq_notification_1` (`service_id`),
  UNIQUE KEY `uq_notification_2` (`member_id`, `event_key_hash`),
  KEY `ix_notification_1` (`member_id`, `is_suppressed`, `read_at`, `created_at`),
  CONSTRAINT `fk_notification_1`
    FOREIGN KEY (`member_id`) REFERENCES `member` (`member_id`),
  CONSTRAINT `ck_notification_order` CHECK (notification_type IN ('booking','cancel','reply','review','schedule','pending','approval','report','inquiry','promo','recommend','order')),
  CONSTRAINT `ck_notification_2` CHECK (is_suppressed IN (0,1)),
  CONSTRAINT `ck_notification_3` CHECK ((is_suppressed = 1 AND read_at IS NULL) OR (is_suppressed = 0 AND message IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 추천 행동 기록 / activity_event
CREATE TABLE `activity_event` (
  `event_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `member_id` BIGINT UNSIGNED NOT NULL,
  `content_id` BIGINT UNSIGNED NOT NULL,
  `event_type` VARCHAR(30) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (event_id),
  KEY ix_activity (member_id, created_at),
  FOREIGN KEY (member_id) REFERENCES `member`(member_id),
  FOREIGN KEY (content_id) REFERENCES content(content_id),
  CHECK (event_type IN ('view','click','favorite','unfavorite','plan_add','confirmed','cancelled','not_interested'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 중개 주문 요청 / store_order
CREATE TABLE `store_order` (
  `order_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_id` VARCHAR(100) NOT NULL,
  `item_id` BIGINT UNSIGNED NOT NULL,
  `buyer_id` BIGINT UNSIGNED NOT NULL,
  `seller_id` BIGINT UNSIGNED NOT NULL,
  `title_snapshot` VARCHAR(100) NOT NULL,
  `unit_price_krw` BIGINT UNSIGNED NOT NULL,
  `quantity` INT UNSIGNED NOT NULL,
  `request_note` VARCHAR(500) NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'requested',
  `notification_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`order_id`),
  UNIQUE KEY uq_store_order (`service_id`),
  KEY ix_store_seller (seller_id, status, created_at),
  KEY ix_store_buyer (buyer_id, created_at),
  FOREIGN KEY (item_id) REFERENCES content_item(item_id),
  FOREIGN KEY (buyer_id) REFERENCES `member`(member_id),
  FOREIGN KEY (seller_id) REFERENCES `member`(member_id),
  FOREIGN KEY (notification_id) REFERENCES notification(notification_id),
  CHECK (quantity BETWEEN 1 AND 99),
  CHECK (status IN ('requested','accepted','declined'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `content_image_embedding` (
  `image_id` BIGINT UNSIGNED NOT NULL,
  `model_version` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `image_sha256` BINARY(32) NOT NULL,
  `embedding_dim` SMALLINT UNSIGNED NOT NULL,
  `embedding_blob` BLOB NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`image_id`, `model_version`),
  CONSTRAINT `fk_content_image_embedding_1` FOREIGN KEY (`image_id`) REFERENCES `content_image` (`image_id`) ON DELETE CASCADE,
  CONSTRAINT `ck_content_image_embedding_1` CHECK (embedding_dim BETWEEN 1 AND 16383 AND OCTET_LENGTH(embedding_blob) = 4 * embedding_dim)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 장소별 주간 행동 통계 / content_activity_stats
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


-- Active cultural tag edges: preserve disabled links in base tables.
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
-- 전용 표가 없는 정보 / app_record
CREATE TABLE `app_record` (
  `record_kind` VARCHAR(40) NOT NULL,
  `record_key` VARCHAR(190) COLLATE utf8mb4_bin NOT NULL,
  `record_data` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`record_kind`, `record_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
-- 올린 사진 / app_photo
CREATE TABLE `app_photo` (
  `photo_hash` CHAR(64) NOT NULL,
  `photo_data` MEDIUMBLOB NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`photo_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE VIEW active_content_tag AS
SELECT ct.content_id, ct.tag_id, ct.frequency
FROM content_tag ct JOIN tag t ON t.tag_id = ct.tag_id
WHERE t.use_yn = 'Y' AND ct.is_detached = 0
  AND (ct.is_original = 1 OR ct.is_assigned = 1);

CREATE VIEW active_member_interest AS
SELECT mi.member_id, mi.tag_id
FROM member_interest mi JOIN tag t ON t.tag_id = mi.tag_id
JOIN `member` m ON m.member_id = mi.member_id
WHERE t.use_yn = 'Y' AND m.interest_enabled = 1;

CREATE VIEW active_tag_relation AS
SELECT r.* FROM tag_relation r
JOIN tag a ON a.tag_id = r.from_tag_id
JOIN tag b ON b.tag_id = r.to_tag_id
WHERE a.use_yn = 'Y' AND b.use_yn = 'Y';

CREATE VIEW public_recommendable_content AS
SELECT * FROM content WHERE publication_status = 'public'
  AND operating_status NOT IN ('closed','temporary_closed') AND recommend_yn = 'Y' AND duplicate_of IS NULL;
-- Callers must additionally apply access, demo policy, region, category and actual booking availability.

CREATE VIEW member_open_reservation_count AS
SELECT o.member_id, COUNT(*) AS reservation_count
FROM reservation r JOIN reservation_hold h ON h.hold_id = r.hold_id
JOIN booking_owner o ON o.owner_id = h.owner_id
WHERE r.status = 'confirmed' AND o.member_id IS NOT NULL GROUP BY o.member_id;
-- LEFT JOIN with `member` and COALESCE(count,0) to display zero.

CREATE VIEW member_unread_notification_count AS
SELECT member_id, COUNT(*) AS unread_count FROM notification
WHERE is_suppressed = 0 AND read_at IS NULL GROUP BY member_id;

DELIMITER $$
CREATE TRIGGER audit_booking_offer AFTER UPDATE ON booking_offer FOR EACH ROW
BEGIN
  IF NOT (OLD.unit_price_krw <=> NEW.unit_price_krw) THEN
    IF @actor_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing price actor'; END IF;
    INSERT INTO audit_log(actor_id, action, target_type, target_ref, before_price, after_price)
    VALUES (@actor_id,'price_change','booking_offer',NEW.offer_id,OLD.unit_price_krw,NEW.unit_price_krw);
  END IF;
END$$
CREATE TRIGGER audit_content_detail AFTER UPDATE ON content_detail FOR EACH ROW
BEGIN
  IF NOT (OLD.display_price_krw <=> NEW.display_price_krw) THEN
    IF @actor_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing price actor'; END IF;
    INSERT INTO audit_log(actor_id, action, target_type, target_ref, before_price, after_price)
    VALUES (@actor_id,'price_change','content_detail',NEW.content_id,OLD.display_price_krw,NEW.display_price_krw);
  END IF;
END$$
CREATE TRIGGER plan_day_insert BEFORE INSERT ON travel_plan_item FOR EACH ROW
BEGIN
  DECLARE max_day INT;
  SELECT nights+1 INTO max_day FROM travel_plan WHERE plan_id=NEW.plan_id FOR UPDATE;
  IF NEW.day_no>max_day THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Day beyond plan'; END IF;
END$$
CREATE TRIGGER plan_day_update BEFORE UPDATE ON travel_plan_item FOR EACH ROW
BEGIN
  DECLARE max_day INT;
  SELECT nights+1 INTO max_day FROM travel_plan WHERE plan_id=NEW.plan_id FOR UPDATE;
  IF NEW.day_no>max_day THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Day beyond plan'; END IF;
END$$
CREATE TRIGGER plan_shorten BEFORE UPDATE ON travel_plan FOR EACH ROW
BEGIN
  IF NEW.nights<OLD.nights AND EXISTS (SELECT 1 FROM travel_plan_item WHERE plan_id=OLD.plan_id AND day_no>NEW.nights+1 FOR UPDATE)
  THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Move stops before shortening plan'; END IF;
END$$
DELIMITER ;

SHOW VARIABLES LIKE 'max_allowed_packet';

SELECT
  (SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE') AS tables_cnt,
  (SELECT COUNT(*) FROM information_schema.views
    WHERE table_schema = DATABASE()) AS views_cnt,
  (SELECT COUNT(*) FROM information_schema.triggers
    WHERE trigger_schema = DATABASE()) AS triggers_cnt;
