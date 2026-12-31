# 나들이 v4.8.6 사진 URL 연동

## 동작 및 참조 위치

- 사진 원천은 `data/v21/FINAL/tables/content_image.csv`다. `content_id`로 같은 폴더의 `content.csv`와 결합하고 `service_id`를 통해 웹 카탈로그의 장소와 연결한다. 원본 URL은 4,909행, 고유 URL은 4,850개다.
- `pipelines/build.py`가 `sort_order`, `image_id` 순으로 정렬한 URL과 출처·권리·참고 여부를 `data/processed/bundle.json`의 장소별 `sourceImages`에 생성한다. `rows.json`에는 원본 적재용 4,909행을 그대로 보존한다.
- `apps/api/src/modules/content/source-images.js`에서 대표 이미지(cover), 갤러리(gallery), 사진별 출처(photoCredits)를 생성한다. `content/index.js`에서 기존 사진 관리 필터 전에 적용한다. 숨김 처리 시 사진과 출처를 모두 제거하고 캐시를 무효화한다.
- `apps/web/src/shared/ui.js`의 photo/SafeImage가 목록 대표 사진을 렌더링하며 `apps/web/src/features/gallery.js`가 상세 갤러리를 렌더링한다. 브라우저에서 원본 URL로 직접 요청한다. 지연 로딩, 실패 시 대체 UI, 출처 표시를 적용했다. 서버가 외부 URL을 프록시하거나 파일을 다운로드하지 않는다.
- 원본 URL 호스트는 tong.visitkorea.or.kr 4,847행, thesool.com 62행이다. 원본의 HTTP URL도 변경하지 않는다. HTTPS 환경에서는 HTTP 이미지가 차단될 수 있다. 링크 유효성, 실제 사진 일치도, 원 제공처의 공개 이용 조건은 아직 검수하지 않았다.
- 로컬 V21 검색 10,702곳 중 4,782곳·4,804행이 연결된다. 참고·보류 1,518곳은 계속 검색 제외 상태이고 그 사진 105행도 적재 데이터에 유지된다. 사진 없는 검색 대상 5,920곳에 다른 장소 사진을 붙이지 않는다. 같은 URL은 같은 장소의 갤러리에서만 중복 표시하지 않는다.
- `apps/api/src/infrastructure/db.js`의 SQL 카탈로그 쿼리에서 같은 `content_id`의 `content_image`를 조회한다. 운영 공개 조회는 참고 전용 사진을 제외하며 권리 정보 없는 사진은 투영하지 않는다. 관리자의 참고 사진 확인은 가능하다. V21 모든 사진은 참고용으로 등록되어 있으므로 공개 전 별도 검수가 필요하다. DB와 스키마를 직접 변경하지 않았다.
- `content_image_embedding` 저장소는 유지하며 이미지 다운로드 또는 벡터화는 이번에 수행하지 않았다. 향후 필요하면 승인된 URL에서 별도 배치 작업으로 다운로드하고 프로젝트 ZIP과 별도 이미지 저장소에서 관리한다.

## 검증

- 원천 48파일과 DB 24파일, rows.json 및 mapping.json 바이트 동일. bundle.json에서 새 sourceImages만 제거하면 종전 전체 payload와 완전히 동일(검색 벡터, ID, 태그, 좌표 포함).
- npm test 157/157, eval:search 30/30, eval:real(4,782곳/4,804행), db:check(46,711행), build 통과.
- 실제 외부 URL의 응답 및 모바일 실기기, 실제 MySQL 연동은 미검증. 이전 출시 차단 조건(draft 공개 상태 등)은 그대로 유지한다.
- 순수 이미지 바이너리 추가 0바이트. bundle.json 31,539,186 → 32,498,540바이트 (+959,354). 사진 표시 시 브라우저 네트워크 사용량은 별도다.

## 브라우저 검증

- PHOTO PASS 320
- PHOTO PASS 390
- PHOTO PASS 768
- PHOTO PASS 1024
- PHOTO PASS 1366
- PHOTO PASS 1920
실제 React 사진 컴포넌트를 로컬 정상·404 시험 파일로 검증했다. 오프스크린 브라우저의 지연 로딩 속성을 확인하고 시험용으로만 eager 전환했다. 외부 원본 사진 로딩 검증과 전체 페이지 검증은 별개다.

공유 프로젝트 ZIP은 약 22.26MB이며 이전 규칙 반영본 대비 약 0.11MB 증가했다.
