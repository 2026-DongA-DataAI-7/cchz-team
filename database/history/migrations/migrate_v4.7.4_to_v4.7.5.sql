-- MySQL 8.0.16+ / existing v4.7.4 only. Back up, pause writes, run once. DDL auto-commits.
ALTER TABLE content_item ADD COLUMN extra_detail JSON NULL AFTER price_krw;
ALTER TABLE notification_setting DROP CHECK `ck_notification_setting_1`, ADD CONSTRAINT `ck_notification_setting_order` CHECK (notification_type IN ('all','booking','cancel','reply','review','schedule','pending','approval','report','inquiry','promo','recommend','order'));
ALTER TABLE notification DROP CHECK `ck_notification_1`, ADD CONSTRAINT `ck_notification_order` CHECK (notification_type IN ('booking','cancel','reply','review','schedule','pending','approval','report','inquiry','promo','recommend','order'));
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
