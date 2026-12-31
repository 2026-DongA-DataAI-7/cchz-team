-- Apply once to a verified 4.8.1 schema. Never run after a fresh 4.8.2 installation.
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
