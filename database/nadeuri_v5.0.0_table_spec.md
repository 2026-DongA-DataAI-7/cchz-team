# 나들이 v5.0.0 테이블 명세서

대분류는 category.category_name, 원본 업종은 content.original_category, 세부 분류는 content.subcategory에 저장한다. NULL일 때만 content_detail.extra_detail의 $.subcategory를 호환 조회하고, V21에서 분류가 미확정인 값은 NULL로 유지한다. 기존 JSON은 보존하며 신규 분류를 중복 기록하지 않는다. 관리자 정정은 MySQL 콘텐츠의 정식 컬럼을 갱신한다. DB_MODE=mysql에서는 입점 검토본, 게시물, 회원, 리뷰, 문의, 알림, 일정, 배너를 모두 DB에 저장한다. DB_MODE=memory에서는 서버 메모리에만 둔다.

Oracle MySQL 8.0.16+ · InnoDB · utf8mb4_0900_ai_ci · 47개 테이블 · 351개 컬럼 · 6개 뷰 · 5개 트리거

빈 스키마에서 nadeuri_v5.0.0_schema.sql 하나만 적용한다. 내부 키는 BIGINT UNSIGNED이며 외부 요청에는 service_id를 사용한다. DATETIME(3)은 UTC, 방문 시각과 영업 시각은 한국 현지 시각, 금액은 원 단위 정수다. NULL은 미확인 값으로 0과 구별한다.

## 적용 방법

|DB 상태|실행할 파일|
|---|---|
|신규 빈 DB|`nadeuri_v5.0.0_schema.sql` 한 번|
|검증된 v4.9.15|백업 후 migrations/migrate_v4.9.15_to_v5.0.0.sql 한 번|
|검증된 v4.9.14|history/migrations/migrate_v4.9.14_to_v4.9.15.sql을 먼저 적용한 뒤 위 파일을 적용한다.|
|검증된 v4.9.6|history/migrations/migrate_v4.9.6_to_v4.9.14.sql을 먼저 적용한 뒤 위 파일을 적용한다.|
|검증된 v4.9.5|history/migrations/migrate_v4.9.5_to_v4.9.6.sql을 먼저 적용한 뒤 위 파일을 적용한다.|
|검증된 v4.8.2|history/migrations/migrate_v4.8.2_to_v4.9.5.sql을 먼저 적용한 뒤 위 파일을 적용한다.|
|검증된 v4.8.1|history/migrations/migrate_v4.8.1_to_v4.8.2.sql을 먼저 적용한 뒤 위 파일을 적용한다.|
|이전 버전|history/ 보관 자료와 실제 스키마를 먼저 대조한다.|

v4.9.15로 되돌릴 때는 app_record와 app_photo를 백업한 뒤 migrations/rollback_v5.0.0_to_v4.9.15.sql을 쓴다. 올린 사진과 일정 원문은 사라진다.

신규 DB와 기존 DB 스크립트는 함께 실행하지 않는다. DDL은 자동 커밋된다.
상품의 extra_detail에는 images, blocks, included, excluded, caution, refund, category, state, revision을 저장한다. 등록·편집은 pending, 검수 후 public, 비노출 hidden, 판매자 숨김 private, 삭제 deleted를 사용한다. 재고 0은 품절이다. 기존 검수 상태가 없는 상품은 승인 전까지 비공개다. 주문은 판매자에게 전달하는 요청이며 결제나 배송을 실행하지 않는다. notification과 notification_setting은 order 유형을 허용한다.

- 회원 테이블에 인증 여부·시각·제공자·마스킹 번호·비교용 해시·중복 방지용 생성 컬럼을 추가했다. 기존 회원의 초기값은 미인증이다.
- 인증된 번호는 가입 대기, 사업자 검토, 활성 상태를 통틀어 한 계정만 보유할 수 있다. 반려·탈퇴 시 생성 컬럼은 NULL이 된다. 인증 정보를 직접 입력할 경우 반드시 유효한 해시를 함께 저장해야 한다.
- v5.0.0 서버는 회원가입, 로그인 유지, 리뷰, 배너, 일정을 DB에 저장한다. 시연 계정은 메모리 모드에만 있고 SQL 실행으로 생기지 않는다.

## v4.2에서 v4.6까지의 주요 변경

- travel_plan은 half_day와 day에 0박, overnight에 1~30박을 저장한다. 기존 1n2d와 2n3d는 각각 overnight 1박과 2박으로 대응한다. day_no는 1부터 nights+1까지 허용한다.
- mode는 car, walk, publictraffic, bicycle 중 하나다. 위치 검색은 위도·경도 복합 인덱스로 범위를 좁힌 뒤 실제 거리를 계산한다.
- walk_in과 reservation_visit은 각각 1, 0, NULL이다. 사이트 예약은 활성 상품과 잔여 회차를 별도로 확인한다.
- audit_log의 가격 변경은 같은 연결에서 @actor_id를 지정해야 한다. 이전 또는 이후 값이 NULL인 변경도 기록한다.
- activity_event는 회원 행동을 분리한다. 조회하지 않은 항목을 부정 평가로 간주하지 않는다. tag_type은 그룹 매핑과 겹쳐 제거했고 대표 태그명에 고유 제약을 추가했다.

## 테이블 목록

|번호|테이블|용도|컬럼 수|
|---:|---|---|---:|
|1|`member`|회원정보|25|
|2|`member_consent`|회원 약관 동의 이력|7|
|3|`business`|사업자 정보|13|
|4|`category`|콘텐츠 분류|3|
|5|`source`|데이터 출처|5|
|6|`region`|행정구역|6|
|7|`content`|전통문화 콘텐츠|22|
|8|`content_detail`|콘텐츠 상세정보|12|
|9|`content_image`|콘텐츠 이미지|7|
|10|`content_revision`|입점 콘텐츠 검토본|10|
|11|`content_item`|콘텐츠 세부 항목|11|
|12|`audit_log`|관리 작업 이력|10|
|13|`tag_group`|태그 그룹|3|
|14|`tag`|통합 태그|3|
|15|`tag_term`|태그 표기·동의어·번역|6|
|16|`tag_group_mapping`|태그 그룹 연결|2|
|17|`tag_relation`|연관 태그|3|
|18|`content_tag`|콘텐츠 태그|6|
|19|`member_interest`|회원 관심정보|3|
|20|`favorite`|찜한 콘텐츠|3|
|21|`assistant_question`|AI 추천 질문|7|
|22|`booking_offer`|체험 예약 설정|11|
|23|`offer_time`|예약 기본 회차|2|
|24|`reservation_slot`|날짜별 예약 회차|5|
|25|`guest_contact`|비회원 예약 연락처|5|
|26|`booking_owner`|예약 주체|3|
|27|`reservation_hold`|예약 결제 대기|19|
|28|`reservation`|예약 정보|9|
|29|`reservation_history`|예약 상태 변경 이력|6|
|30|`review`|리뷰|12|
|31|`review_image`|리뷰 이미지|4|
|32|`review_report`|리뷰 신고|5|
|33|`travel_plan`|여행 일정|11|
|34|`travel_plan_item`|여행 일정 상세|8|
|35|`recommendation_feedback`|추천 피드백|4|
|36|`inquiry`|고객 문의|11|
|37|`notification_setting`|알림 수신 설정|4|
|38|`notification`|알림 이벤트|11|
|39|`activity_event`|추천 행동 기록|5|
|40|`store_order`|중개 주문 요청|12|
|41|`content_image_embedding`|이미지 임베딩|6|
|42|`content_activity_stats`|장소별 주간 행동 통계|5|
|43|`member_area`|회원이 연 나들이 지도 조각|4|
|44|`member_area_log`|나들이 지도 조각을 담고 지운 기록|6|
|45|`content_event`|축제·공연의 기간|9|
|46|`app_record`|전용 표가 없는 정보|4|
|47|`app_photo`|올린 사진|3|

## 01 · 회원정보 · `member`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`member_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`login_id`|로그인아이디|VARCHAR(50)|불가|—|—|
|`password_hash`|비밀번호해시|VARCHAR(255)|불가|—|—|
|`password_salt`|해시솔트|VARCHAR(64)|불가|—|—|
|`email`|이메일|VARCHAR(254)|가능|—|—|
|`email_verified_at`|이메일 인증 시각|DATETIME(3)|가능|—|—|
|`nickname`|닉네임|VARCHAR(30)|불가|—|—|
|`nickname_code`|구분코드|CHAR(4)|가능|—|—|
|`role`|회원권한|VARCHAR(20)|불가|DEFAULT 'member'|—|
|`account_status`|계정상태|VARCHAR(20)|불가|DEFAULT 'pending'|—|
|`profile_image_ref`|프로필이미지|VARCHAR(500)|가능|—|—|
|`avatar_type`|기본프로필|VARCHAR(10)|불가|DEFAULT 'neutral'|—|
|`interest_enabled`|개인화사용|BOOLEAN|불가|DEFAULT FALSE|—|
|`interest_version`|답한 동의 문구 버전. NULL은 답하지 않음|SMALLINT UNSIGNED|가능|NULL|—|
|`interest_consented_at`|그 문구에 처음 동의한 시각 UTC. 꺼져 있으면 NULL|DATETIME(3)|가능|NULL|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|
|`updated_at`|변경시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)|—|
|`last_login_at`|최근로그인|DATETIME(3)|가능|—|—|
|`phone_verified`|휴대폰 번호 인증 여부|BOOLEAN|불가|DEFAULT FALSE|—|
|`phone_verified_at`|휴대폰 인증 시각 · UTC|DATETIME(3)|가능|NULL|—|
|`phone_provider`|인증 제공자|VARCHAR(24)|가능|NULL|—|
|`phone_masked`|마스킹한 번호|VARCHAR(20)|가능|NULL|—|
|`phone_hash`|정규화 번호의 HMAC-SHA256 16진수|CHAR(64) CHARACTER SET ascii|가능|NULL|—|
|`active_phone_hash`|중복 방지용 해시|CHAR(64)|가능|인증 완료 및 active·pending·review이면 phone_hash, 그 외 NULL · STORED|UNIQUE|

- UNIQUE KEY `uq_active_phone` (`active_phone_hash`)

- UNIQUE KEY `uq_member_1` (`service_id`)

- UNIQUE KEY `uq_member_2` (`login_id`)

- UNIQUE KEY `uq_member_3` (`email`)

- UNIQUE KEY `uq_member_4` (`nickname`, `nickname_code`)

- CONSTRAINT `ck_member_1` CHECK (role IN ('member','partner','admin','root'))

- CONSTRAINT `ck_member_2` CHECK (account_status IN ('pending','review','active','rejected','withdrawn'))

- CONSTRAINT `ck_member_3` CHECK (avatar_type IN ('neutral','blue','pink'))

- CONSTRAINT `ck_member_4` CHECK (interest_enabled IN (0,1))

- CONSTRAINT `ck_member_5` CHECK (interest_enabled = 0 OR (interest_version IS NOT NULL AND interest_consented_at IS NOT NULL))

## 02 · 회원 약관 동의 이력 · `member_consent`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`consent_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`version`|버전|VARCHAR(50)|불가|—|—|
|`terms_yn`|약관동의|BOOLEAN|가능|—|—|
|`privacy_yn`|개인정보동의|BOOLEAN|가능|—|—|
|`marketing_yn`|마케팅동의|BOOLEAN|불가|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- KEY `ix_member_consent_1` (`member_id`, `created_at`)

- CONSTRAINT `ck_member_consent_1` CHECK (terms_yn IN (0,1))

- CONSTRAINT `ck_member_consent_2` CHECK (privacy_yn IN (0,1))

- CONSTRAINT `ck_member_consent_3` CHECK (marketing_yn IN (0,1))

## 03 · 사업자 정보 · `business`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`business_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`registration_no`|사업자등록번호|CHAR(10)|불가|—|—|
|`company_name`|상호명|VARCHAR(160)|불가|—|—|
|`representative`|대표자|VARCHAR(160)|불가|—|—|
|`opened_on`|개업일|DATE|불가|—|—|
|`address`|전체주소|VARCHAR(255)|불가|—|—|
|`sector`|업종|VARCHAR(160)|불가|—|—|
|`verification_data`|검증자료|JSON|가능|—|—|
|`rejection_reason`|반려사유|VARCHAR(400)|가능|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|
|`reviewed_at`|검토시각|DATETIME(3)|가능|—|—|
|`reviewer_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → member.member_id|

- UNIQUE KEY `uq_business_1` (`member_id`)

- UNIQUE KEY `uq_business_2` (`registration_no`)

## 04 · 콘텐츠 분류 · `category`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`category_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`category_name`|분류명|VARCHAR(50)|불가|—|—|
|`sort_order`|표시순서|INT UNSIGNED|불가|DEFAULT 0|—|

- UNIQUE KEY `uq_category_1` (`category_name`)

## 05 · 데이터 출처 · `source`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`source_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`source_code`|출처코드|VARCHAR(80)|불가|—|—|
|`source_name`|출처명|VARCHAR(150)|불가|—|—|
|`source_url`|원문주소|VARCHAR(500)|가능|—|—|
|`usage_terms`|이용조건|TEXT|가능|—|—|

- UNIQUE KEY `uq_source_1` (`source_code`)

## 06 · 행정구역 · `region`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`region_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`parent_region_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → region.region_id|
|`region_name`|지역명|VARCHAR(100)|불가|—|—|
|`abbr`|지역약칭|VARCHAR(50)|불가|—|—|
|`aliases`|별칭|JSON|가능|—|—|

- UNIQUE KEY `uq_region_1` (`service_id`)

## 07 · 전통문화 콘텐츠 · `content`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`content_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`category_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → category.category_id|
|`source_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → source.source_id|
|`source_record_id`|원천자료ID|VARCHAR(150)|가능|—|—|
|`business_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → business.business_id|
|`content_name`|콘텐츠명|VARCHAR(200)|불가|—|—|
|`original_category`|원본분류|VARCHAR(50)|불가|—|—|
|`subcategory`|세부 분류|VARCHAR(50)|가능|NULL|복합 인덱스 2열|
|`region_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → region.region_id|
|`region_text`|지역표기|VARCHAR(100)|가능|—|—|
|`address`|전체주소|VARCHAR(255)|가능|—|—|
|`latitude`|위도(WGS84)|DECIMAL(9,6)|가능|—|—|
|`longitude`|경도(WGS84)|DECIMAL(9,6)|가능|—|—|
|`description`|소개|MEDIUMTEXT|가능|—|—|
|`source_url`|원문주소|VARCHAR(500)|가능|—|—|
|`publication_status`|게시상태|VARCHAR(20)|불가|DEFAULT 'draft'|—|
|`operating_status`|영업상태|VARCHAR(20)|불가|DEFAULT 'unknown'|—|
|`recommend_yn`|추천허용|CHAR(1)|불가|DEFAULT 'N'|—|
|`is_demo`|시연여부|BOOLEAN|불가|DEFAULT FALSE|—|
|`checked_at`|확인일|DATE|가능|—|—|
|`duplicate_of`|원본콘텐츠|BIGINT UNSIGNED|가능|—|FK → content.content_id|

- UNIQUE KEY `uq_content_1` (`service_id`)

- UNIQUE KEY `uq_content_2` (`source_id`, `source_record_id`)

- UNIQUE KEY `uq_content_3` (`business_id`)

- KEY ix_geo (latitude, longitude)

- CHECK (latitude IS NULL OR latitude <> 0 OR longitude <> 0)

- KEY `ix_content_category_subcategory` (`category_id`, `subcategory`)
- KEY `ix_content_1` (`region_id`, `category_id`, `publication_status`)

- CONSTRAINT `ck_content_1` CHECK (publication_status IN ('draft','public','suspended'))

- CONSTRAINT `ck_content_2` CHECK (operating_status IN ('open','temporary_closed','closed','unknown'))

- CONSTRAINT `ck_content_3` CHECK (recommend_yn IN ('Y','N'))

- CONSTRAINT `ck_content_4` CHECK (is_demo IN (0,1))

- CONSTRAINT `ck_content_5` CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))

## 08 · 콘텐츠 상세정보 · `content_detail`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`content_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → content.content_id|
|`walk_in`|상시방문가능여부|BOOLEAN|가능|—|—|
|`reservation_visit`|예약방문가능여부|BOOLEAN|가능|—|—|
|`selection_year`|선정유효연도|SMALLINT UNSIGNED|가능|—|—|
|`opening_hours`|영업안내|VARCHAR(255)|가능|—|—|
|`closed_days`|휴무일|VARCHAR(255)|가능|—|—|
|`price_info`|가격안내|VARCHAR(255)|가능|—|—|
|`display_price_krw`|표시금액|BIGINT UNSIGNED|가능|—|—|
|`phone`|연락처|VARCHAR(50)|가능|—|—|
|`reservation_info`|예약안내|VARCHAR(255)|가능|—|—|
|`website_url`|홈페이지|VARCHAR(500)|가능|—|—|
|`extra_detail`|분류별상세|JSON|가능|—|—|

- CHECK (walk_in IN (0,1) AND reservation_visit IN (0,1))

## 09 · 콘텐츠 이미지 · `content_image`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`image_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`content_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → content.content_id|
|`image_ref`|이미지경로|VARCHAR(500)|불가|—|—|
|`image_source`|사진출처|VARCHAR(200)|가능|—|—|
|`rights`|사용권한|VARCHAR(200)|가능|—|—|
|`is_reference`|참고사진여부|BOOLEAN|불가|DEFAULT FALSE|—|
|`sort_order`|표시순서|INT UNSIGNED|불가|—|—|

- UNIQUE KEY `uq_content_image_1` (`content_id`, `sort_order`)

- CONSTRAINT `ck_content_image_1` CHECK (is_reference IN (0,1))

## 10 · 입점 콘텐츠 검토본 · `content_revision`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`revision_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`business_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → business.business_id|
|`content_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → content.content_id|
|`payload`|제출자료|JSON|불가|—|—|
|`review_status`|검토상태|VARCHAR(20)|불가|—|—|
|`reviewer_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → member.member_id|
|`review_reason`|검토사유|VARCHAR(400)|가능|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|
|`reviewed_at`|검토시각|DATETIME(3)|가능|—|—|

- UNIQUE KEY `uq_content_revision_1` (`service_id`)

- KEY `ix_content_revision_1` (`business_id`, `review_status`)

- CONSTRAINT `ck_content_revision_1` CHECK (review_status IN ('draft','pending','approved','rejected'))

## 11 · 콘텐츠 세부 항목 · `content_item`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`item_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`content_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → content.content_id|
|`item_type`|세부종류|VARCHAR(20)|불가|—|—|
|`title`|제목|VARCHAR(100)|불가|—|—|
|`description`|소개|MEDIUMTEXT|가능|—|—|
|`price_krw`|항목가격|BIGINT UNSIGNED|가능|—|—|
|`extra_detail`|상품 확장 정보|JSON|가능|NULL|—|
|`stock_info`|재고|DECIMAL(12,2)|가능|—|—|
|`duration_minutes`|진행시간(분)|SMALLINT UNSIGNED|가능|—|—|
|`image_ref`|이미지경로|VARCHAR(500)|가능|—|—|
|`sort_order`|표시순서|INT UNSIGNED|불가|—|—|

- UNIQUE KEY `uq_content_item_1` (`content_id`, `sort_order`)

- CONSTRAINT `ck_content_item_1` CHECK (item_type IN ('experience','product','room','menu','event'))

- CONSTRAINT `ck_content_item_2` CHECK (duration_minutes IS NULL OR duration_minutes <= 1440)

- CONSTRAINT `ck_content_item_3` CHECK (stock_info IS NULL OR stock_info >= 0)

## 12 · 관리 작업 이력 · `audit_log`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`audit_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`actor_id`|처리회원|BIGINT UNSIGNED|가능|—|FK → member.member_id|
|`action`|처리내용|VARCHAR(100)|불가|—|—|
|`target_type`|대상종류|VARCHAR(50)|불가|—|—|
|`target_ref`|대상식별값|VARCHAR(200)|가능|—|—|
|`reason`|사유|TEXT|가능|—|—|
|`change_data`|변경내역|JSON|가능|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|
|`before_price`|변경전금액|BIGINT UNSIGNED|가능|—|—|
|`after_price`|변경후금액|BIGINT UNSIGNED|가능|—|—|

- KEY `ix_audit_log_1` (`target_type`, `target_ref`, `created_at`)

## 13 · 태그 그룹 · `tag_group`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`group_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`name`|이름|VARCHAR(100)|불가|—|—|
|`normalized_name`|정규화명|VARCHAR(120)|불가|—|—|

- UNIQUE KEY `uq_tag_group_1` (`normalized_name`)

## 14 · 통합 태그 · `tag`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`tag_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`tag_name`|대표태그명|VARCHAR(100)|불가|—|—|
|`use_yn`|사용여부|CHAR(1)|불가|DEFAULT 'Y'|—|

- UNIQUE KEY uq_tag_name (tag_name)

- CHECK (CHAR_LENGTH(TRIM(tag_name)) > 0)

- CONSTRAINT `ck_tag_1` CHECK (use_yn IN ('Y','N'))

## 15 · 태그 표기·동의어·번역 · `tag_term`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`term_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`tag_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → tag.tag_id|
|`term_text`|표기문자열|VARCHAR(120)|불가|—|—|
|`normalized_term`|정규화어휘|VARCHAR(160) COLLATE utf8mb4_bin|불가|—|—|
|`term_type`|표기유형|VARCHAR(20)|불가|—|—|
|`language_code`|언어코드|VARCHAR(10)|가능|—|—|

- UNIQUE KEY `uq_tag_term_1` (`normalized_term`)

- CONSTRAINT `ck_tag_term_1` CHECK (term_type IN ('canonical','alias','translation'))

## 16 · 태그 그룹 연결 · `tag_group_mapping`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`tag_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → tag.tag_id|
|`group_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → tag_group.group_id|

## 17 · 연관 태그 · `tag_relation`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`from_tag_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → tag.tag_id|
|`to_tag_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → tag.tag_id|
|`relation_type`|관계유형|VARCHAR(30)|불가|—|PK|

- CONSTRAINT `ck_tag_relation_1` CHECK (from_tag_id <> to_tag_id)

## 18 · 콘텐츠 태그 · `content_tag`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`content_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → content.content_id|
|`tag_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → tag.tag_id|
|`frequency`|실측빈도|INT UNSIGNED|가능|—|—|
|`is_original`|원본연결|BOOLEAN|불가|DEFAULT FALSE|—|
|`is_assigned`|수동연결|BOOLEAN|불가|DEFAULT FALSE|—|
|`is_detached`|연결해제|BOOLEAN|불가|DEFAULT FALSE|—|

- CONSTRAINT `ck_content_tag_1` CHECK (is_original IN (0,1))

- CONSTRAINT `ck_content_tag_2` CHECK (is_assigned IN (0,1))

- CONSTRAINT `ck_content_tag_3` CHECK (is_detached IN (0,1))

- CONSTRAINT `ck_content_tag_4` CHECK (is_original = 1 OR is_assigned = 1)

## 19 · 회원 관심정보 · `member_interest`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`member_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → member.member_id|
|`tag_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → tag.tag_id|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

## 20 · 찜한 콘텐츠 · `favorite`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`member_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → member.member_id|
|`content_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → content.content_id|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- KEY `ix_favorite_1` (`member_id`, `created_at`)

## 21 · AI 추천 질문 · `assistant_question`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`question_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`language_code`|언어코드|CHAR(2)|불가|—|—|
|`category_name`|분류명|VARCHAR(50)|불가|—|—|
|`question_text`|질문내용|VARCHAR(200)|불가|—|—|
|`is_active`|활성여부|BOOLEAN|불가|DEFAULT TRUE|—|
|`sort_order`|표시순서|INT UNSIGNED|불가|DEFAULT 0|—|

- UNIQUE KEY `uq_assistant_question_1` (`service_id`)

- CONSTRAINT `ck_assistant_question_1` CHECK (language_code IN ('ko','en','ja'))

- CONSTRAINT `ck_assistant_question_2` CHECK (is_active IN (0,1))

## 22 · 체험 예약 설정 · `booking_offer`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`offer_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`content_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → content.content_id|
|`booking_type`|인원별또는단독|VARCHAR(20)|불가|—|—|
|`capacity`|회차정원|SMALLINT UNSIGNED|불가|—|—|
|`unit_price_krw`|예약단가|BIGINT UNSIGNED|불가|—|—|
|`min_minutes`|최소시간(분)|SMALLINT UNSIGNED|불가|—|—|
|`max_minutes`|최대시간(분)|SMALLINT UNSIGNED|불가|—|—|
|`prep_minutes`|준비시간(분)|SMALLINT UNSIGNED|불가|DEFAULT 0|—|
|`open_time`|영업시작|TIME|불가|—|—|
|`close_time`|영업종료|TIME|불가|—|—|
|`is_active`|활성여부|BOOLEAN|불가|DEFAULT TRUE|—|

- UNIQUE KEY `uq_booking_offer_1` (`content_id`)

- CONSTRAINT `ck_booking_offer_1` CHECK (booking_type IN ('person','exclusive'))

- CONSTRAINT `ck_booking_offer_2` CHECK (capacity > 0)

- CONSTRAINT `ck_booking_offer_3` CHECK (unit_price_krw > 0)

- CONSTRAINT `ck_booking_offer_4` CHECK (min_minutes BETWEEN 1 AND 1440)

- CONSTRAINT `ck_booking_offer_5` CHECK (max_minutes BETWEEN min_minutes AND 1440)

- CONSTRAINT `ck_booking_offer_6` CHECK (prep_minutes <= 1440)

- CONSTRAINT `ck_booking_offer_7` CHECK (close_time > open_time)

- CONSTRAINT `ck_booking_offer_8` CHECK (is_active IN (0,1))

## 23 · 예약 기본 회차 · `offer_time`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`offer_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → booking_offer.offer_id|
|`start_time`|시작시간|TIME|불가|—|PK|

## 24 · 날짜별 예약 회차 · `reservation_slot`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`slot_id`|회차ID|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`offer_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → booking_offer.offer_id|
|`starts_at`|회차시작시각|DATETIME(3)|불가|—|—|
|`capacity`|회차정원|SMALLINT UNSIGNED|불가|—|—|
|`blocked_units`|차단수량|SMALLINT UNSIGNED|불가|DEFAULT 0|—|

- UNIQUE KEY `uq_reservation_slot_1` (`offer_id`, `starts_at`)

- CONSTRAINT `ck_reservation_slot_1` CHECK (capacity > 0)

- CONSTRAINT `ck_reservation_slot_2` CHECK (blocked_units <= capacity)

## 25 · 비회원 예약 연락처 · `guest_contact`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`guest_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`email_ciphertext`|암호화이메일|VARBINARY(1024)|불가|—|—|
|`email_lookup_hmac`|이메일조회용검증값|BINARY(32)|불가|—|—|
|`verified_at`|검증시각|DATETIME(3)|불가|—|—|
|`is_demo`|시연여부|BOOLEAN|불가|DEFAULT TRUE|—|

- UNIQUE KEY `uq_guest_contact_1` (`email_lookup_hmac`, `is_demo`)

- CONSTRAINT `ck_guest_contact_1` CHECK (is_demo IN (0,1))

## 26 · 예약 주체 · `booking_owner`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`owner_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`member_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → member.member_id|
|`guest_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → guest_contact.guest_id|

- UNIQUE KEY `uq_booking_owner_1` (`member_id`)

- UNIQUE KEY `uq_booking_owner_2` (`guest_id`)

- CONSTRAINT `ck_booking_owner_1` CHECK ((member_id IS NOT NULL AND guest_id IS NULL) OR (member_id IS NULL AND guest_id IS NOT NULL))

## 27 · 예약 결제 대기 · `reservation_hold`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`hold_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`owner_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → booking_owner.owner_id|
|`slot_id`|회차ID|BIGINT UNSIGNED|불가|—|FK → reservation_slot.slot_id|
|`request_id`|중복요청방지키|VARCHAR(100)|불가|—|—|
|`quantity`|인원수|SMALLINT UNSIGNED|불가|—|—|
|`reserved_units`|점유수량|SMALLINT UNSIGNED|불가|—|—|
|`booking_type`|인원별또는단독|VARCHAR(20)|불가|—|—|
|`unit_price_krw`|예약단가|BIGINT UNSIGNED|불가|—|—|
|`amount_krw`|총액|BIGINT UNSIGNED|불가|—|—|
|`name_snapshot`|예약당시명칭|VARCHAR(200)|불가|—|—|
|`min_minutes`|최소시간(분)|SMALLINT UNSIGNED|불가|—|—|
|`max_minutes`|최대시간(분)|SMALLINT UNSIGNED|불가|—|—|
|`prep_minutes`|준비시간(분)|SMALLINT UNSIGNED|불가|—|—|
|`policy_snapshot`|예약당시정책|VARCHAR(500)|불가|—|—|
|`expires_at`|만료시각|DATETIME(3)|불가|—|—|
|`state`|진행단계|VARCHAR(20)|불가|—|—|
|`active_guard`|유효선점중복방지|TINYINT|가능|GENERATED ALWAYS AS (CASE WHEN state IN ('held','consumed') THEN 1 ELSE NULL END) STORED|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- UNIQUE KEY `uq_reservation_hold_1` (`service_id`)

- UNIQUE KEY `uq_reservation_hold_2` (`owner_id`, `request_id`)

- UNIQUE KEY `uq_reservation_hold_3` (`owner_id`, `slot_id`, `active_guard`)

- KEY `ix_reservation_hold_1` (`slot_id`, `state`, `expires_at`)

- CONSTRAINT `ck_reservation_hold_1` CHECK (state IN ('held','consumed','released','expired','cancelled'))

- CONSTRAINT `ck_reservation_hold_2` CHECK (booking_type IN ('person','exclusive'))

- CONSTRAINT `ck_reservation_hold_3` CHECK (quantity BETWEEN 1 AND 100)

- CONSTRAINT `ck_reservation_hold_4` CHECK (reserved_units >= quantity)

- CONSTRAINT `ck_reservation_hold_5` CHECK (unit_price_krw > 0)

- CONSTRAINT `ck_reservation_hold_6` CHECK (amount_krw = unit_price_krw * CASE WHEN booking_type = 'exclusive' THEN 1 ELSE quantity END)

- CONSTRAINT `ck_reservation_hold_7` CHECK (min_minutes BETWEEN 1 AND 1440)

- CONSTRAINT `ck_reservation_hold_8` CHECK (max_minutes BETWEEN min_minutes AND 1440)

- CONSTRAINT `ck_reservation_hold_9` CHECK (prep_minutes <= 1440)

## 28 · 예약 정보 · `reservation`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`reservation_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`hold_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → reservation_hold.hold_id|
|`status`|처리상태|VARCHAR(20)|불가|DEFAULT 'confirmed'|—|
|`payment_service_id`|결제식별자|VARCHAR(100)|불가|—|—|
|`payment_status`|결제상태|VARCHAR(20)|불가|DEFAULT 'paid_demo'|—|
|`refunded_krw`|환불금액|BIGINT UNSIGNED|불가|DEFAULT 0|—|
|`cancel_reason`|취소사유|VARCHAR(200)|가능|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- UNIQUE KEY `uq_reservation_1` (`service_id`)

- UNIQUE KEY `uq_reservation_2` (`hold_id`)

- UNIQUE KEY `uq_reservation_3` (`payment_service_id`)

- CONSTRAINT `ck_reservation_1` CHECK (status IN ('confirmed','completed','cancelled','no_show'))

- CONSTRAINT `ck_reservation_2` CHECK (payment_status IN ('paid_demo','refunded_demo'))

- CONSTRAINT `ck_reservation_3` CHECK ((status = 'cancelled' AND payment_status = 'refunded_demo') OR (status <> 'cancelled' AND payment_status = 'paid_demo' AND refunded_krw = 0))

## 29 · 예약 상태 변경 이력 · `reservation_history`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`history_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`reservation_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → reservation.reservation_id|
|`status`|처리상태|VARCHAR(20)|불가|—|—|
|`actor_id`|처리회원|BIGINT UNSIGNED|가능|—|FK → member.member_id|
|`reason`|사유|VARCHAR(200)|가능|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- KEY `ix_reservation_history_1` (`reservation_id`, `created_at`)

- CONSTRAINT `ck_reservation_history_1` CHECK (status IN ('confirmed','completed','cancelled','no_show'))

## 30 · 리뷰 · `review`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`review_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`content_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → content.content_id|
|`reservation_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → reservation.reservation_id|
|`general_guard`|일반리뷰중복방지|TINYINT|가능|GENERATED ALWAYS AS (CASE WHEN reservation_id IS NULL THEN 1 ELSE NULL END) STORED|—|
|`score`|평점 (0.5 단위, 화면은 2배)|DECIMAL(2,1)|불가|—|—|
|`review_text`|리뷰본문|VARCHAR(800)|불가|—|—|
|`is_hidden`|숨김여부|BOOLEAN|불가|DEFAULT FALSE|—|
|`hidden_reason`|숨김사유|VARCHAR(200)|가능|—|—|
|`reply_text`|답글|VARCHAR(800)|가능|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- UNIQUE KEY `uq_review_1` (`service_id`)

- UNIQUE KEY `uq_review_2` (`reservation_id`)

- UNIQUE KEY `uq_review_3` (`member_id`, `content_id`, `general_guard`)

- KEY `ix_review_1` (`content_id`, `is_hidden`, `created_at`)

- CONSTRAINT `ck_review_half` CHECK (score BETWEEN 0.5 AND 5 AND MOD(score * 2, 1) = 0)

- CONSTRAINT `ck_review_2` CHECK (is_hidden IN (0,1))

## 31 · 리뷰 이미지 · `review_image`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`review_image_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`review_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → review.review_id|
|`image_ref`|이미지경로|VARCHAR(500)|불가|—|—|
|`sort_order`|표시순서|TINYINT UNSIGNED|불가|—|—|

- UNIQUE KEY `uq_review_image_1` (`review_id`, `sort_order`)

- CONSTRAINT `ck_review_image_1` CHECK (sort_order BETWEEN 0 AND 4)

## 32 · 리뷰 신고 · `review_report`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`report_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`review_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → review.review_id|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`reason`|사유|VARCHAR(200)|불가|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- UNIQUE KEY `uq_review_report_1` (`review_id`, `member_id`)

## 33 · 여행 일정 · `travel_plan`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`plan_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`mode`|이동수단|VARCHAR(16)|불가|DEFAULT 'car'|—|
|`nights`|숙박일수(0~30)|TINYINT UNSIGNED|불가|DEFAULT 0|—|
|`plan_name`|일정명|VARCHAR(50)|불가|—|—|
|`region_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → region.region_id|
|`start_date`|여행시작일|DATE|가능|—|—|
|`plan_length`|일정유형|VARCHAR(20)|불가|—|—|
|`party_size`|여행인원|SMALLINT UNSIGNED|불가|—|—|
|`updated_at`|변경시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)|—|

- UNIQUE KEY uq_plan_service (service_id)

- CHECK (mode IN ('car','walk','publictraffic','bicycle'))

- UNIQUE KEY `uq_travel_plan_1` (`member_id`, `plan_name`)

- CONSTRAINT `ck_travel_plan_1` CHECK ((plan_length IN ('half_day','day') AND nights=0) OR (plan_length='overnight' AND nights BETWEEN 1 AND 30))

- CONSTRAINT `ck_travel_plan_2` CHECK (party_size > 0)

## 34 · 여행 일정 상세 · `travel_plan_item`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`plan_item_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`plan_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → travel_plan.plan_id|
|`content_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → content.content_id|
|`reservation_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → reservation.reservation_id|
|`day_no`|일차(1~31)|TINYINT UNSIGNED|불가|—|—|
|`sort_order`|표시순서|INT UNSIGNED|불가|—|—|
|`visit_time`|방문시각|TIME|가능|—|—|
|`stay_minutes`|체류시간(분)|SMALLINT UNSIGNED|가능|—|—|

- CHECK (stay_minutes BETWEEN 1 AND 1440)

- UNIQUE KEY `uq_travel_plan_item_1` (`plan_id`, `day_no`, `sort_order`)

- CONSTRAINT `ck_travel_plan_item_1` CHECK (day_no BETWEEN 1 AND 31)

## 35 · 추천 피드백 · `recommendation_feedback`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`member_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → member.member_id|
|`content_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → content.content_id|
|`feedback_type`|피드백종류|VARCHAR(20)|불가|—|—|
|`updated_at`|변경시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)|—|

- CONSTRAINT `ck_recommendation_feedback_1` CHECK (feedback_type IN ('hide','like','dislike'))

## 36 · 고객 문의 · `inquiry`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`inquiry_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|불가|—|—|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`content_id`|연결 식별자|BIGINT UNSIGNED|가능|—|FK → content.content_id|
|`inquiry_type`|문의분류|VARCHAR(20)|불가|—|—|
|`status`|처리상태|VARCHAR(20)|불가|DEFAULT 'received'|—|
|`inquiry_text`|문의본문|VARCHAR(800)|불가|—|—|
|`answer_text`|답변|VARCHAR(800)|가능|—|—|
|`answerer_id`|답변회원|BIGINT UNSIGNED|가능|—|FK → member.member_id|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|
|`answered_at`|답변시각|DATETIME(3)|가능|—|—|

- UNIQUE KEY `uq_inquiry_1` (`service_id`)

- CONSTRAINT `ck_inquiry_1` CHECK (inquiry_type IN ('service','correction'))

- CONSTRAINT `ck_inquiry_2` CHECK (status IN ('received','answered'))

- CONSTRAINT `ck_inquiry_3` CHECK ((status = 'received' AND answer_text IS NULL AND answered_at IS NULL) OR (status = 'answered' AND answer_text IS NOT NULL AND answered_at IS NOT NULL))

## 37 · 알림 수신 설정 · `notification_setting`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`member_id`|내부 식별자|BIGINT UNSIGNED|불가|—|PK · FK → member.member_id|
|`notification_type`|알림종류|VARCHAR(20)|불가|—|PK|
|`enabled`|활성여부|BOOLEAN|불가|—|—|
|`updated_at`|변경시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)|—|

- CONSTRAINT `ck_notification_setting_order` CHECK (notification_type IN ('all','booking','cancel','reply','review','schedule','pending','approval','report','inquiry','promo','recommend','order'))

- CONSTRAINT `ck_notification_setting_2` CHECK (enabled IN (0,1))

## 38 · 알림 이벤트 · `notification`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`notification_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부문자열ID|VARCHAR(100)|가능|—|—|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`notification_type`|알림종류|VARCHAR(20)|불가|—|—|
|`event_key_hash`|이벤트키해시|BINARY(32)|불가|—|—|
|`event_key`|이벤트키|TEXT|불가|—|—|
|`message`|안내문|TEXT|가능|—|—|
|`target_data`|대상정보|JSON|가능|—|—|
|`is_suppressed`|알림숨김|BOOLEAN|불가|DEFAULT FALSE|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|
|`read_at`|읽은시각|DATETIME(3)|가능|—|—|

- UNIQUE KEY `uq_notification_1` (`service_id`)

- UNIQUE KEY `uq_notification_2` (`member_id`, `event_key_hash`)

- KEY `ix_notification_1` (`member_id`, `is_suppressed`, `read_at`, `created_at`)

- CONSTRAINT `ck_notification_order` CHECK (notification_type IN ('booking','cancel','reply','review','schedule','pending','approval','report','inquiry','promo','recommend','order'))

- CONSTRAINT `ck_notification_2` CHECK (is_suppressed IN (0,1))

- CONSTRAINT `ck_notification_3` CHECK ((is_suppressed = 1 AND read_at IS NULL) OR (is_suppressed = 0 AND message IS NOT NULL))

## 39 · 추천 행동 기록 · `activity_event`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`event_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`member_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`content_id`|연결 식별자|BIGINT UNSIGNED|불가|—|FK → content.content_id|
|`event_type`|행동종류|VARCHAR(30)|불가|—|—|
|`created_at`|생성시각|DATETIME(3)|불가|DEFAULT CURRENT_TIMESTAMP(3)|—|

- KEY ix_activity (member_id, created_at)

- CHECK (event_type IN ('view','click','favorite','unfavorite','plan_add','confirmed','cancelled','not_interested'))

## 40 · 중개 주문 요청 · `store_order`

|컬럼|의미|데이터형|NULL 허용|기본값|키 및 참조|
|---|---|---|---|---|---|
|`order_id`|내부 식별자|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`service_id`|외부 주문 식별자|VARCHAR(100)|불가|—|UQ|
|`item_id`|상품|BIGINT UNSIGNED|불가|—|content_item.item_id|
|`buyer_id`|요청자|BIGINT UNSIGNED|불가|—|member.member_id|
|`seller_id`|판매자|BIGINT UNSIGNED|불가|—|member.member_id|
|`title_snapshot`|요청 당시 상품명|VARCHAR(100)|불가|—|—|
|`unit_price_krw`|요청 당시 단가|BIGINT UNSIGNED|불가|—|—|
|`quantity`|요청 수량|INT UNSIGNED|불가|—|1~99|
|`request_note`|요청사항|VARCHAR(500)|가능|—|—|
|`status`|처리 상태|VARCHAR(20)|불가|'requested'|requested / accepted / declined|
|`notification_id`|주문 알림|BIGINT UNSIGNED|불가|—|notification.notification_id|
|`created_at`|요청 시각 UTC|DATETIME(3)|불가|CURRENT_TIMESTAMP(3)|—|

```sql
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

```

## 41 · 이미지 임베딩 · `content_image_embedding`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`image_id`|원본 이미지|BIGINT UNSIGNED|불가|—|PK 1, FK content_image.image_id ON DELETE CASCADE|
|`model_version`|모델 및 전처리 버전|VARCHAR(128) ASCII ascii_bin|불가|—|PK 2|
|`image_sha256`|원본 바이트 해시|BINARY(32)|불가|—|—|
|`embedding_dim`|차원 수|SMALLINT UNSIGNED|불가|—|CHECK 1~16383|
|`embedding_blob`|Float32 little-endian|BLOB|불가|—|CHECK 길이 = 차원 수 × 4바이트|
|`updated_at`|갱신 시각|DATETIME(3)|불가|CURRENT_TIMESTAMP(3) 자동 기록 및 갱신|—|

모든 열은 NOT NULL이다. 이미지 ID와 모델 버전이 복합 기본키다. 이번에 빈 표만 생성한다. 원본 교체 시 해당 이미지의 벡터를 같은 트랜잭션에서 제거하고 재생성 전에는 검색에서 제외한다. 읽을 때 원본 해시와 모델 버전을 확인한다.

```sql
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
```


## 42 · 장소별 주간 행동 통계 · `content_activity_stats`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`content_id`|장소|BIGINT UNSIGNED|불가|—|PK 1, FK content.content_id|
|`period_start`|한 주의 시작일(한국 시간 월요일)|DATE|불가|—|PK 2, CHECK 월요일|
|`event_type`|행동종류|VARCHAR(30)|불가|—|PK 3, activity_event와 같은 8가지|
|`event_count`|그 주의 행동 수|INT UNSIGNED|불가|—|CHECK event_count ≥ member_count|
|`member_count`|그 주에 행동한 서로 다른 회원 수|INT UNSIGNED|불가|—|CHECK 5 이상|

- 통계 목적이 적힌 문구에 동의한 활성 회원의 `activity_event`를 끝난 주 단위로 합친다. 동의한 시각보다 앞선 기록은 세지 않는다. 회원 ID, IP, 세션 ID, 개별 행동 시각은 없다.
- 회원 5명 미만인 묶음은 행을 만들지 않는다. 행이 없는 것은 0이 아니라 "없거나 5명 미만"을 뜻한다.
- 한 번 들어간 행은 고치거나 지우지 않는다. 다시 집계해도 숫자가 늘지 않는다. 회원이 철회하거나 탈퇴해도 확정된 행은 그대로 둔다.
- `member_count`는 주마다 따로 센 값이므로 여러 주를 더해 한 달의 회원 수로 쓰지 않는다. `event_count`는 더할 수 있으나 숨긴 묶음은 빠져 있다.

```sql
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
```

## 43 · 회원이 연 나들이 지도 조각 · `member_area`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`member_id`|회원|BIGINT UNSIGNED|불가|—|PK 1, FK → member.member_id|
|`area_key`|지도 조각 이름표|VARCHAR(20)|불가|—|PK 2|
|`open_method`|연 방법|VARCHAR(10)|불가|—|CHECK preview, stay|
|`opened_at`|처음 연 시각 UTC|DATETIME(3)|불가|CURRENT_TIMESTAMP(3)|—|

- `area_key`는 `apps/web/src/features/scratch/areas.js`의 `key`다. 서버가 167개 목록에 있는 값만 받는다. 저장한 뒤에는 화면 이름이 바뀌어도 `key`를 바꾸지 않는다. `region`은 실데이터의 행정구역 표라 조각과 단위가 달라 연결하지 않는다.
- `preview`는 홈페이지 미리보기에서 연 조각이다. `stay`는 휴대폰 앱이 3시간 머문 것을 확인한 조각에 쓸 값이며 지금 서버는 만들지 않는다. "처음부터"는 `preview`만 지운다.
- 같은 조각을 다시 열어도 처음 연 시각과 방법을 유지한다. 계급은 조각 수로 계산하므로 저장하지 않는다.
- 위치 좌표와 머문 시간은 저장하지 않는다. 탈퇴하면 같은 거래에서 지운다.

```sql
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
```

## 44 · 나들이 지도 조각을 담고 지운 기록 · `member_area_log`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`log_id`|기록 순서|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`member_id`|회원|BIGINT UNSIGNED|불가|—|FK → member.member_id|
|`area_key`|지도 조각 이름표|VARCHAR(20)|불가|—|member_area와 같은 값|
|`action`|한 일|VARCHAR(10)|불가|—|CHECK open, clear|
|`open_method`|연 방법|VARCHAR(10)|불가|—|CHECK preview, stay|
|`created_at`|기록 시각 UTC|DATETIME(3)|불가|CURRENT_TIMESTAMP(3)|—|

- 부정한 방법으로 조각을 채운 계정을 확인하기 위한 기록이다. `member_area`를 바꾸는 거래에서 함께 넣고, 넣은 행은 고치지 않는다. "처음부터"로 조각을 지워도 남는다.
- 이미 연 조각을 다시 보낸 요청은 바뀐 것이 없으므로 남기지 않는다.
- 다녀온 지역과 시각이 담긴 개인정보다. 관리자만 조회하고, 조회한 사실을 관리 기록에 남긴다. 좌표, IP, 기기 정보는 넣지 않는다. 탈퇴하면 같은 거래에서 지운다.

```sql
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
```

## 45 · 축제·공연의 기간 · `content_event`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`event_id`|기간 번호|BIGINT UNSIGNED|불가|AUTO_INCREMENT|PK|
|`content_id`|축제나 공연|BIGINT UNSIGNED|불가|—|FK → content.content_id · 시작일과 함께 고유(빈 시작일도 하나)|
|`event_kind`|종류|VARCHAR(10)|불가|—|CHECK 축제, 공연, 이벤트|
|`start_date`|시작일(한국 날짜)|DATE|가능|—|종료일과 함께 비우거나 함께 채운다|
|`end_date`|종료일(한국 날짜)|DATE|가능|—|시작일 이후. 그날까지 진행 중|
|`yearly_yn`|매년 같은 날짜로 반복|CHAR(1)|불가|N|Y이면 기간이 1년보다 짧아야 한다|
|`always_yn`|상시 운영|CHAR(1)|불가|N|Y이면 날짜를 비운다|
|`closed_on`|관리자가 일찍 끝낸 날(한국 날짜)|DATE|가능|—|—|
|`notice_days`|시작 며칠 전부터 "준비 중"으로 보일지|SMALLINT UNSIGNED|불가|30|0은 시작일부터 표시 · 최대 365|

- 한 축제에 기간을 여러 줄 둔다. 날짜가 해마다 바뀌면 해마다 한 줄을 더하고, 지난 줄은 남긴다. 해마다 날짜가 같을 때만 yearly_yn을 Y로 하고 처음 열린 기간을 적는다. 12월에서 2월처럼 해를 넘길 수 있다. 2월 29일은 평년에 2월 28일로 본다.
- 날짜 없는 줄은 한 축제에 하나만 둘 수 있어 상시 운영이나 일정 미정이 겹치지 않는다.
- 두 날짜가 비어 있고 always_yn이 N이면 일정 미정이고 사용자 목록에 나오지 않는다. 원본에 날짜가 없으면 추정해서 넣지 않는다.
- 진행 중, 준비 중, 종료는 저장하지 않고 한국 날짜로 계산한다.
- closed_on은 그날 이후에 끝나는 첫 회차만 끝낸다. 그래서 매년 반복은 다음 해에 다시 열린다.
- event_kind는 한 축제의 모든 줄에 같은 값을 넣는다. 기간을 바꾸면 이전 값과 새 값을 같은 거래에서 audit_log에 남긴다.

```sql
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
```

## 46 · 전용 표가 없는 정보 · `app_record`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`record_kind`|정보 종류|VARCHAR(40)|불가||기본키 1|
|`record_key`|종류 안에서의 이름|VARCHAR(190)|불가||기본키 2 · 대소문자 구별|
|`record_data`|내용|JSON|불가||앱이 읽고 쓰는 형식 그대로|
|`updated_at`|마지막 저장 시각|DATETIME(3)|불가|CURRENT_TIMESTAMP(3)|UTC|

- 전용 표가 있는 정보는 여기에 따로 두지 않는다. 전용 표로 다 담을 수 없는 나머지만 둔다.
- plan은 일정 원문이다. 같은 저장에서 travel_plan과 travel_plan_item도 함께 바꾼다. 이름은 회원 service_id 뒤에 /를 붙인다.
- 회원이 탈퇴하면 그 회원의 plan, plans, member를 지운다.
- 비밀번호, 인증 문구, 연락처 원문은 넣지 않는다. 로그인 유지 정보는 비교용 해시만 둔다.

```sql
CREATE TABLE `app_record` (
  `record_kind` VARCHAR(40) NOT NULL,
  `record_key` VARCHAR(190) COLLATE utf8mb4_bin NOT NULL,
  `record_data` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`record_kind`, `record_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

## 47 · 올린 사진 · `app_photo`

|컬럼|의미|데이터형|NULL 허용|기본값 또는 생성 규칙|키 및 참조|
|---|---|---|---|---|---|
|`photo_hash`|사진 내용의 SHA-256|CHAR(64)|불가||기본키 · 같은 사진은 한 번만 저장|
|`photo_data`|JPEG 사진|MEDIUMBLOB|불가|||
|`created_at`|올린 시각|DATETIME(3)|불가|CURRENT_TIMESTAMP(3)|UTC · 같은 사진을 다시 올리면 새로 적음|

- 다른 표에는 `/api/photo/<photo_hash>` 주소만 적는다.
- 어디에서도 쓰지 않고 올린 지 하루가 지난 사진은 서버가 하루에 한 번 지운다.

```sql
CREATE TABLE `app_photo` (
  `photo_hash` CHAR(64) NOT NULL,
  `photo_data` MEDIUMBLOB NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`photo_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

## 조회 뷰와 변경 검증

아래 구문은 스키마 원문에서 추출했다.

```sql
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
```



관리자와 사업자 소개의 문단 내 서식 runs는 선택 속성이다. 기존 일반 문장도 허용한다.
