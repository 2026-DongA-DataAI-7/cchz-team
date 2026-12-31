-- MySQL 8.0.16+. Back up first. Run once on a v4.7.3 database, never on a fresh v4.7.4 install.
-- Stop writers first. ALTER TABLE and CREATE VIEW cause implicit commits.
ALTER TABLE content
  ADD COLUMN subcategory VARCHAR(50) NULL AFTER original_category,
  ADD INDEX ix_content_category_subcategory (category_id, subcategory);

START TRANSACTION;
-- Reuse the existing goods ID unless the store category already exists.
UPDATE category old_c LEFT JOIN category new_c ON new_c.category_name='스토어'
SET old_c.category_name='스토어'
WHERE old_c.category_name='굿즈' AND new_c.category_id IS NULL;
UPDATE content c JOIN category old_c ON old_c.category_id=c.category_id
JOIN category new_c ON new_c.category_name='스토어'
SET c.category_id=new_c.category_id WHERE old_c.category_name='굿즈';

UPDATE tag_group g LEFT JOIN tag_group dest ON dest.normalized_name='스토어'
SET g.name='스토어',g.normalized_name='스토어'
WHERE g.name='굿즈' AND dest.group_id IS NULL;

-- Preserve the JSON for older readers. Leave missing values NULL for the shared classifier.
UPDATE content c LEFT JOIN content_detail d ON d.content_id=c.content_id
SET c.subcategory=CASE
  WHEN c.original_category IN ('소장거리','굿즈','스토어') THEN '소장거리·관광기념품'
  WHEN c.original_category IN ('전통주','양조장') THEN '전통주/양조장'
  WHEN d.extra_detail->>'$.subcategory' IN ('박물관','박물관·전시') THEN '박물관/전시'
  WHEN d.extra_detail->>'$.subcategory' IN ('전통주·양조장','양조장','전통주') THEN '전통주/양조장'
  WHEN d.extra_detail->>'$.subcategory'='떡·한과·전통차' THEN '디저트/카페'
  WHEN d.extra_detail->>'$.subcategory' IN ('일반 관광지','사찰','박물관/전시','문화시설','국보','전통시장','공연·축제','공방','공방 체험','전통주/양조장','일반 숙소','한옥스테이','음식점','한식','디저트/카페','소장거리·관광기념품') THEN d.extra_detail->>'$.subcategory'
  WHEN c.original_category='즐길거리' OR d.extra_detail->>'$.subcategory'='즐길거리'
    THEN CASE WHEN c.content_name REGEXP '시장|장터' THEN '전통시장'
              WHEN c.content_name REGEXP '공연|축제' THEN '공연·축제' ELSE '일반 관광지' END
  ELSE NULL END
WHERE c.subcategory IS NULL;
COMMIT;
-- Refresh the column list captured by SELECT * when this view was created.
CREATE OR REPLACE VIEW public_recommendable_content AS
SELECT * FROM content WHERE publication_status = 'public'
  AND operating_status NOT IN ('closed','temporary_closed') AND recommend_yn = 'Y' AND duplicate_of IS NULL;
SELECT category_id,subcategory,COUNT(*) AS total FROM content GROUP BY category_id,subcategory;
