-- v4.7.5 -> v4.7.6. No DDL or data changes. Optional read-only column checks.
SELECT item_id, content_id, stock_info, extra_detail FROM content_item LIMIT 0;
SELECT c.service_id, m.service_id, c.operating_status, c.publication_status
FROM content c JOIN business b ON b.business_id=c.business_id
JOIN `member` m ON m.member_id=b.member_id LIMIT 0;
SELECT CONCAT_WS('#',m.nickname,m.nickname_code) AS author
FROM review r JOIN `member` m ON m.member_id=r.member_id LIMIT 0;
