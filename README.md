# 나들이 v5.0.42
- START_SERVER.bat: MySQL에 연결한 서버. 처음에는 [MySQL 서버 켜기](docs/mysql-setup.md)를 순서대로 따른다.
- START_LOCAL.bat: 가상 시연 장소 15건과 로컬 사진·배너
- START_LOCAL.bat empty: 빈 장소 목록 (명령 창에서 실행)
- START_LOCAL.bat tags: 시연 장소에 가상의 30일 태그 집계를 더해 인기순을 바로 확인 (명령 창에서 실행)
- V21 원본, 실데이터 카탈로그, 실데이터 이미지 URL 및 DB 적재 행은 제거됨. 원래 정식 릴리스에는 변경 없음.
- 기존 회귀 테스트용 fixture 73건(이전 실제 양조장 58건 포함)은 테스트 전용이며 실행 데이터와 분리됨.
- START_LOCAL.bat는 DB에 연결하지 않는다. MySQL 서버는 회원, 가게, 예약, 일정을 모두 DB에 저장한다.
- 권한별 로컬 계정: docs/local-accounts.md
- 검증: npm test / npm run eval:search / npm run eval:ui-demo / npm run db:empty / npm run build / npm run lint(처음 한 번 eslint를 내려받음)
- npm run eval:real은 정식 V21 검증이므로 이 판에서는 실행 불가(기존 검증 코드는 보존).
- 배포 ZIP에는 중복 생성물 dist/를 넣지 않는다. START_LOCAL.bat는 소스에서 바로 실행된다. npm start는 자동으로 npm run build를 수행한다.
- 최근 변경: [일정 카드는 이름만 링크로](docs/changes-v5.0.42.md), [물어본 공예인 곳만 보여 주기](docs/changes-v5.0.41.md), [배율 125% 화면에서도 일정 계획 위쪽을 한 줄로](docs/changes-v5.0.40.md), [지도와 단추를 같은 묶음으로](docs/changes-v5.0.39.md), [이어 물어도 앞 질문에 맞는 곳만](docs/changes-v5.0.38.md), [앞 질문에 이어 묻기](docs/changes-v5.0.37.md), [상담 안내는 직접 말한 때만](docs/changes-v5.0.36.md), [17곳 지도와 다가가는 화면](docs/changes-v5.0.35.md), [일정 계획 위쪽을 한 줄로](docs/changes-v5.0.34.md), [안 쓰는 코드와 겹치는 코드 정리](docs/changes-v5.0.33.md), [분명한 결심을 말하면 상담 안내 보이기](docs/changes-v5.0.32.md), [일정 초안 검수에서 나온 다섯 건](docs/changes-v5.0.31.md), [일정 계획을 화면 가득 채우기](docs/changes-v5.0.30.md), [지역 고르기를 한 화면에](docs/changes-v5.0.28.md), [지역 밖 식당에 지역 적기](docs/changes-v5.0.27.md), [입체 지도에서 하나씩 골라 탐색하기](docs/changes-v5.0.26.md), [식당을 못 넣은 까닭 나누기](docs/changes-v5.0.25.md), [검색이 실패했을 때의 안내와 다시 시도](docs/changes-v5.0.24.md), [초안에서 아직 못 하는 고치기 알려 주기](docs/changes-v5.0.23.md), [가까운 옆 지역 식당 쓰기](docs/changes-v5.0.22.md), [회원가입 뒤에도 도우미 일정 이어 담기](docs/changes-v5.0.21.md), [초안의 식사 시간 안내와 되묻기 뒤의 답 읽기](docs/changes-v5.0.20.md), [프로필 메뉴를 가리지 않는 단추](docs/changes-v5.0.19.md), [새 휘장 그림과 오목한 사진](docs/changes-v5.0.18.md), [도우미 초안의 시각과 사진](docs/changes-v5.0.17.md), [로그인한 뒤 도우미 일정 이어 담기](docs/changes-v5.0.16.md), [상단 프로필의 휘장과 칭호](docs/changes-v5.0.15.md), [도우미 일정을 말로 고치기](docs/changes-v5.0.14.md), [위기 판단, 숙소 찾기, AI 점검 명령](docs/changes-v5.0.13.md), [여행 탐색과 장소 카드 속도](docs/changes-v5.0.12.md), [날짜와 붙여 쓴 지역 읽기](docs/changes-v5.0.11.md), [하루 6곳과 도우미 일정 되묻기](docs/changes-v5.0.10.md), [라니가 AI의 문장으로 답하기](docs/changes-v5.0.9.md), [여행 지역, 동선 정리, 지도 크게 보기](docs/changes-v5.0.8.md), [라니의 말풍선](docs/changes-v5.0.7.md), [일정과 지도 다섯 가지](docs/changes-v5.0.6.md), [전통놀이 질문도 AI 검색](docs/changes-v5.0.5.md), [나들이 지도의 번쩍임](docs/changes-v5.0.4.md), [AI 검색 연결](docs/changes-v5.0.3.md), [휘장과 칭호 고르기](docs/changes-v5.0.2.md), [여행 도우미 접기](docs/changes-v5.0.1.md), [MySQL에 저장하는 서버](docs/changes-v5.0.0.md), [일정 계획의 방문 시각과 순서](docs/changes-v4.9.17.md), [리뷰 5점 만점](docs/changes-v4.9.16.md), [액티비티 메뉴와 태그 한 줄](docs/changes-v4.9.15.md), [나들이 지도](docs/changes-v4.9.14.md), [홈의 내 주변 찾기](docs/changes-v4.9.13.md), [여행 도우미 라니](docs/changes-v4.9.12.md), [안내창, 스위치, 매칭도, 태그 인기순, 닉네임 제한](docs/changes-v4.9.11.md), [계정 혼입과 동의 철회 오류 수정](docs/changes-v4.9.10.md), [늦은 응답과 조건 변경 오류 수정, 구조 정리](docs/changes-v4.9.9.md), [탈퇴 뒤 일정 재생성과 경로 조회 오류 수정](docs/changes-v4.9.8.md), [지도 탐색과 일정 계획 오류 수정](docs/changes-v4.9.7.md), [태그 저장과 동의 분리](docs/changes-v4.9.6.md), [주간 행동 통계와 철회 시 삭제](docs/changes-v4.9.5.md), [관리자용 장소별 행동 통계](docs/changes-v4.9.4.md), [동의와 탈퇴 처리 보완](docs/changes-v4.9.3.md), [서버 부하와 개인화 동의](docs/changes-v4.9.2.md), [추천 갱신과 기록 처리](docs/changes-v4.9.1.md), [발견 탭 속도와 추천 정리](docs/changes-v4.9.0.md), [검증 도구와 이전 SQL 복원](docs/changes-v4.8.9.md), [파일 정리](docs/changes-v4.8.8.md), [일정 계산과 사진 없는 화면](docs/changes-v4.8.7.md), [전체 업데이트 이력](docs/nadeuri-history-v5.0.41.txt)
- DB: database/의 v5.0.0 SQL과 명세서를 쓴다. 기존 v4.9.15 DB에는 백업 후 migrations/migrate_v4.9.15_to_v5.0.0.sql을 한 번 적용한다.
- 아래는 정식판의 기존 참고 설명이며 이 판 실행에는 위 내용 우선.

# 나들이 시연판 안내

실데이터의 원본 사진 URL을 로컬 장소 카드와 상세 갤러리에 연결했다. 사진 파일을 프로젝트에 저장하지 않는다. 상세 경로와 공개 정책은 docs/changes-v4.8.6.md를 참고한다.

회원가입 화면의 문자 인증과 로컬 테스트 계정을 수정했다. 실행과 계정은 [로컬 안내](docs/local-accounts.md), 검증 범위는 [변경 보고서](docs/changes-v4.8.5.md)를 참고한다. 신규 DB용 SQL과 명세는 v5.0.0을 쓴다.
Node.js 22.13 이상을 설치하고 ZIP 전체를 새 폴더에 푼다. 기존 프로젝트의 .env를 통째로 복사하지 않는다. START_LOCAL.bat에는 npm install이나 Python, MySQL이 필요 없다.

## Windows에서 시작하기

|실행 파일|시작 상태|
|---|---|
|START_LOCAL.bat|시연 장소 15건만 로드|
|START_LOCAL.bat empty|메모리의 장소와 기본 태그 0건으로 시작|

두 모드 모두 DB를 지우거나 연결하지 않는다. 새 폴더에서 빈 상태를 시험하면 이전 브라우저 저장값과 로컬 관리자 편집 파일의 영향을 줄일 수 있다. 브라우저 상태는 시크릿 창으로 분리한다. 메모리의 가입 및 활동 데이터는 서버를 끄면 사라진다.  두 방식 모두 테스트 계정 4개를 제공한다.

터미널에서는 프로젝트 루트에서 npm run dev를 실행한다. 기본 주소는 http://127.0.0.1:8765/ 이며 포트가 사용 중이면 콘솔에 표시된 주소를 사용한다. 브라우저는 주소마다 따로 저장하므로 포트가 바뀌면 전에 만든 일정이 보이지 않는다. 설정은 .env.example을 .env로 복사하거나 생성된 .env에 필요한 줄만 추가한다. UI 시연은 START_LOCAL.bat를 사용한다. LOCAL_CATALOG=demo는 명시적 로컬 실행에서만 활성화된다. 변경 후 서버를 재시작한다.

## 내 휴대폰으로 확인하기

1. .env에 PHONE_AUTH_PROVIDER=octomo 와 OCTOMO_API_KEY=발급받은키 를 각 줄에 입력하고 START_LOCAL.bat를 다시 실행한다. 키를 브라우저에 입력하거나 커밋하지 않는다.
2. PC에서 http://127.0.0.1:8765/phone-test.html 을 연다. 포트가 달라졌다면 주소의 포트도 바꾼다. 이 페이지는 메모리 개발 서버에서만 제공한다.
3. 본인 번호로 인증을 시작하고 휴대폰 카메라로 QR을 스캔한다. 문자 앱에서 수신 번호 1666-3538과 화면의 일회용 문구를 확인하고 직접 발송한다. 자동 입력이 안 되면 번호와 문구를 직접 입력한다. 문자 비용이 발생할 수 있다.
4. PC에서 인증 확인을 누른다. 기본 제한은 5분이다. 단독 시험 화면은 가입을 진행하지 않는다. 실제 가입 시에는 가입 화면에서 새 인증을 진행한다. 키가 없으면 인증 성공으로 처리하지 않는다. MySQL 인증에는 서버 전용 PHONE_HASH_SECRET도 지정하고 운영 중에는 유지한다.

## 다음 단계인 빈 DB 이식

npm run db:empty로 신규 설치 SQL 구조와 빈 상태를 확인한다. npm run db:check로 메모리에서 46,711행과 외래키를 검증한다. 두 명령은 네트워크 연결을 열지 않는다.

별도의 로컬 MySQL 8.0.16 이상에서만 아래 순서를 사용한다. 기존 DB를 초기화하는 기능은 제공하지 않는다.

1. npm install --no-save --package-lock=false mysql2 를 실행한다. .env에서 DB_HOST=127.0.0.1, DB_PORT=전용서버포트, DB_NAME=nadeuri_v4915_test, DB_USER, DB_PASSWORD를 지정한다. 앱 자체는 DB_MODE=memory로 둬도 된다.
2. npm run db:create 는 이름이 없는 경우에만 새 DB와 47개 테이블, 뷰, 트리거를 만든다. 여기서 멈추면 빈 구조만 남는다. 같은 이름이 이미 있으면 종료한다. DDL은 일괄 롤백되지 않으므로 중간에 실패했다면 먼저 생성 상태를 확인한다.
3. npm run db:import 는 47개 테이블이 모두 빈 경우에만 정규화 자료를 트랜잭션으로 적재한다. 원본 12,220건이 모두 초안이므로 공개 조회 결과는 0건이다. 로컬 미리보기는 별도로 유지한다.
4. 신규 구축 SQL과 database/migrations의 기존 4.9.6 전용 SQL을 함께 실행하지 않는다. history는 과거 자료다. db:seed는 읽기 전용이다.

## 검색과 데이터 갱신

AI 검색 서버의 주소는 .env의 EMBEDDING_API_URL에 적는다. 기본값은 비어 있고 EMBEDDING_TIMEOUT_MS는 5000으로 시작한다. npm run check:ai로 시험한다. 도우미의 자연어 질문을 POST /api/bge/search로 보내고, 주소가 비어 있거나 오류가 발생하면 내장 검색을 쓴다. 자세한 기준은 docs/ai-search.md에 있다.

Python 3.11 이상과 Node를 사용해 python pipelines/build.py 를 실행하면 data/v21에서 재생성한다. 다른 위치는 FINAL과 QA가 들어 있는 경로를 DATA_DIR에 지정한다. 원본 전체 ZIP은 따로 보관한다. 지오코딩은 자동 실행하지 않는다. 검토 결과가 있을 때만 python pipelines/build.py --approved-coordinates 를 사용한다.

변경 범위와 재검증 방법은 docs/changes-v4.8.2.md에 있다.
