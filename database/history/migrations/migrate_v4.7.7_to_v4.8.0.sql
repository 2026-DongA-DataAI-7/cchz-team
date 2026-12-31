-- MySQL 8.0.16+. Back up and test in a clone first. DDL implicitly commits.
-- Run once on the v4.7.7 schema used through app v4.7.9. No score rescaling.
ALTER TABLE content MODIFY COLUMN description MEDIUMTEXT NULL;
ALTER TABLE content_item MODIFY COLUMN description MEDIUMTEXT NULL;
ALTER TABLE review
  DROP CHECK ck_review_1,
  MODIFY COLUMN score DECIMAL(2,1) NOT NULL,
  ADD CONSTRAINT ck_review_half CHECK (score BETWEEN 0.5 AND 5 AND MOD(score * 2, 1) = 0);
