# v4.8.9 검증 도구와 이전 SQL 복원 (2026-12-23)

기능, 화면, 데이터, DB 구조는 v4.8.8과 같다. v4.8.8에서 뺀 파일을 v4.8.7 원본으로 다시 확인해 아래 6개를 내용 그대로 되살렸다.

|파일|되살린 이유|
|---|---|
|`audit1000.mjs`|태그 등록·변경·검색 반영 10종을 100회씩 검사한다. 현재 코드에서 1,000건 통과. 대량 장소 데이터 검사는 아니다.|
|`tests/browser_v43.py`|관리자 콘텐츠 검토, 회원 문의와 답변 알림. 통과|
|`tests/browser_v44.py`|관리자 사진 공개 중지와 복구. 통과|
|`tests/browser_v480.py`|상단바 13개 너비, 사업자 게시글 작성과 승인. 통과|
|`database/history/phone_v47.sql`|v4.6으로 만든 DB에 휴대폰 인증 컬럼을 추가한다. v4.7.4 명세서의 업그레이드 순서에 필요하다.|
|`database/history/migrations/migrate_v4.7.5_to_v4.7.6.sql`|구조 변경 없는 조회 점검용이다. v4.7.7 명세서가 안내한다.|

## 계속 빼 둔 파일
- `audit-extra.mjs`: 태그 이름 충돌 2건을 출력만 한다. 같은 거부 규칙은 `tests/v44.test.js`가 검사한다.
- `tests/browser_v4.py`, `browser_v41.py`, `browser_v45.py`: 현재 화면과 맞지 않아 실패한다. 예를 들어 v45는 로그인 없이 일정 화면을 연다. 취향 피드와 일정 화면은 대신하는 브라우저 검사가 아직 없다.
- `scripts/history/schema_spec.py`: v4.6 전용이라 현재 스키마로는 명세서를 만들지 못한다. 남아 있는 `scripts/schema_spec.py`는 스키마와 명세서의 컬럼 일치만 검사하며 명세서를 만들지는 않는다.
- 과거 이력 5개는 누적 이력에 모두 들어 있다. 나머지 뺀 파일은 v4.8.7 ZIP에만 있으므로 그 ZIP을 보관한다.

## 실행 방법
프로젝트 루트에서 실행한다. 두 검사 모두 테스트용 데이터를 쓴다.

```
node --import ./tests/fixture-env.js audit1000.mjs 0
```

끝의 숫자는 0부터 9까지다. 실패해도 종료 코드는 0이므로 출력의 `fail` 값을 본다.

브라우저 검사는 Python의 playwright와 pillow, Chromium이 필요하다. `CHROMIUM`에 실행 파일 경로를, `NODE_OPTIONS`에 `--import ./tests/fixture-env.js`를 넣고 `python tests/browser_v43.py`처럼 실행한다.

## 확인하지 못한 것
이전 SQL은 실제 MySQL에서 실행하지 않았다. 옛 DB에 적용하기 전에 백업하고 복제본에서 먼저 시험한다.
