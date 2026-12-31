# 모듈 경계와 운영 합의
- content가 places/place_tag 원본 소유. search·recommend는 쓰지 않으며 search는 content 공개 조회만 사용. recommend는 DB 직접 조회 없이 후보·태그·벡터를 인자로 받는 순수 함수.
- Python 파이프라인이 원천을 정규화하고 스냅샷 생성. seed는 운영자용 별도 명령이며 content 데이터 적재 경로. 버전 해시로 일관성 검사. 재시작 전 검증 및 이전 정상 번들 백업은 운영 절차.
- promotion은 일반 일치율/순위를 변경하지 않음. 시연 광고 정책은 50% 임시 기준, 필수 지역/방문/제외 조건 준수. 광고 노출 기록은 향후 promotion 전용 테이블로 분리(미구현).
- assistant는 search 호출 결과를 설명. 입력/응답을 DB에 저장하지 않음. AI 오류에도 일반 API 이용 가능.
- identity 인증 및 activity 사용자 저장 권한 관리. 최근 본 항목 기기 저장은 임시 선택.
- 관리자 대형 화면 보류. 배치 실행은 CLI, `/api/status`는 버전/건수 읽기 전용. 인증된 운영 화면·이력·동시 실행 방지는 후속.
- UI: 이전 v0.4 스타일 기반으로 최신 대화의 사이드바 상시, 배너 축소, 최근 본 상단, 테마·확장 제거. 일정·예약·주문·결제 미구현.
- 실제 운영 전 스키마 승인, 검색 골든셋 독립 검증, 광고 최소 일치율과 카테고리 통일, 회원 이메일/탈퇴·보관 정책 확정.

## v2 transaction demo boundaries
content remains catalogue owner; partner/offer are fictional and separate from public source records. reservation owns demo lifecycle; order reuses it temporarily. inventory computes availability, payment/refund simulate ledger events, settlement calculates hypothetical fees. Actual stock/shipping, transactional MySQL persistence, seller accounts, PG callbacks, authorization and accounting reconciliation remain production gates. No public content is claimed to be bookable. Preferences use content tag vocabulary and are not forced into direct search. UI may show operator actions only inside explicitly labeled simulation.
