# ERD v0.1 (검토용)
```mermaid
erDiagram
  MEMBERS ||--o{ FAVORITES : saves
  PLACES ||--o{ FAVORITES : saved_as
  PLACES ||--o{ PLACE_TAG : has
  TAGS ||--o{ PLACE_TAG : classifies
  MEMBERS { string id PK }
  PLACES { string id PK }
  TAGS { bigint id PK }
  PLACE_TAG { string place_id FK }
  FAVORITES { string member_id FK }
```
- places.payload JSON은 콘텐츠별 가변 속성 전달용 임시 저장소. tags/place_tag는 정규화된 관계를 seed에서 동일 트랜잭션으로 반영; 현재 검색은 content의 JSON 조회를 이용. 이후 정규화 테이블 기준 조회로 전환할지 승인 필요.
- source ID·출처·시연 여부·상태·snapshot_version 유지. 회원 ID와 콘텐츠 ID 타입, 삭제 정책(회원/즐겨찾기 cascade, 콘텐츠 비공개 우선), 이메일 필드, 별도 원천/이미지/광고/로그 테이블은 팀 리뷰 이후 확정.
- DB 자동 마이그레이션 없음. schema 승인 이후 기존 MySQL에 명시적으로 적용.

## v2 거래 확장 초안
```mermaid
erDiagram
 MEMBERS ||--o| USER_PREFERENCES : sets
 PARTNERS ||--o{ OFFERS : provides
 PLACES ||--o{ OFFERS : lists
 OFFERS ||--o{ RESERVATION_SLOTS : schedules
 MEMBERS ||--o{ TRANSACTIONS : creates
 OFFERS ||--o{ TRANSACTIONS : purchased
 RESERVATION_SLOTS o|--o{ TRANSACTIONS : reserves
 TRANSACTIONS ||--o{ PAYMENTS : pays
 PAYMENTS ||--o{ REFUNDS : refunds
 TRANSACTIONS ||--o| SETTLEMENTS : settles
 TRANSACTIONS ||--o{ TRANSACTION_EVENTS : tracks
```
실제 거래 SQL은 `002_v2_draft.sql` 검토용. 상품 배송·재고, 업종별 예약 정책, 사업자 권한, 세금 증빙, 개인정보 보존 정책은 승인 후 확정한다.
