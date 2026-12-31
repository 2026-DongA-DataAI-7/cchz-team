-- 5.0.0에서 4.9.15로 되돌린다. 앱을 먼저 4.9.15용으로 되돌리고 실행한다. 다른 테이블은 건드리지 않는다.
-- 올린 사진과 전용 표가 없는 정보(일정 원문, 찜과 취향의 일부, 태그 순서, 배너)가 모두 사라진다. 실행 전에 백업하고 복원까지 확인한다.
--   mysqldump --single-transaction --set-gtid-purged=OFF --hex-blob <DB> app_record app_photo > app_v500_backup.sql
DROP TABLE `app_photo`;
DROP TABLE `app_record`;
