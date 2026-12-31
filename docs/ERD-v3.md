# v3 ERD 초안
```
users_v3 1---1 local_credentials
users_v3 1---N user_identities (provider+subject UNIQUE)
users_v3 1---N sessions_v3
users_v3 N---N partners_v3 (partner_members)
partners_v3 1---N offers_v3 N---1 content/places
 offers_v3 1---N reservation_slots_v3
 reservation_slots_v3 1---N reservation_holds_v3
 reservation_slots_v3 1---N reservations_v3
 reservation_holds_v3 1---0..1 reservations_v3
 users_v3 OR guest_contacts_v3 1---N reservations_v3
 reservations_v3 1---N payments_v3 1---N refunds_v3
 reservations_v3 1---N reservation_events_v3
```
기존 favorite/preferences/tag/translation/search schema와 연결은 팀 승인 후. 실제 상태 전이: hold → paid/confirmed (결제 성공과 슬롯 갱신 원자성 필요) 또는 expired/released; confirmed → cancelled/completed/no_show. 결제 및 환불 상태와 별도 관리. 외부 예약은 슬롯 blocked 수량만 저장, 외부 고객·가격 기록 없음. 실제 운영 전 잠금 및 멱등성, PG 대사, 취소 정책 스냅샷, 개인정보 암호화 및 보존/삭제, 소셜 로그인 연결 검증 필수.
