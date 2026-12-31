-- 4.9.15에서 4.9.14로 되돌린다. 앱을 먼저 4.9.14용으로 되돌리고 실행한다. 다른 테이블은 건드리지 않는다.
-- content_event에 저장한 축제 기간이 모두 사라진다. 실행 전에 백업하고 복원까지 확인한다.
--   mysqldump --single-transaction --set-gtid-purged=OFF <DB> content_event > content_event_backup.sql
DROP TABLE `content_event`;
