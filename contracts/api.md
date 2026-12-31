# API 계약 v0.1
모든 일반 응답 JSON; 실패 {error:string}. 같은 origin, 회원 인증 HttpOnly SameSite=Strict 쿠키.
| 메서드 | 경로 | 입력/응답 |
|---|---|---|
| GET | /api/status | mode, count, real, demo, regions, categories, tags, version |
| GET | /api/catalogue | 활성 콘텐츠 배열 |
| POST | /api/search | {q,tags[],region,category,visit}; {conditions,results,promotions,notice,version} |
| GET | /api/places/:id | {place,related[]} (같은 지역, 거리 아님) |
| POST | /api/register | {id,password,nickname} → 회원 요약 |
| POST | /api/login | {id,password} → 회원 요약 + 쿠키 |
| POST | /api/logout | {} → ok |
| GET/DELETE | /api/me | 현재 회원 / 탈퇴 |
| GET/POST | /api/favorites | 배열 / {id,on:boolean} → 배열 |
| POST | /api/assistant | {q}; NDJSON {type:chunk/fallback/done,text?,mode?}, 요청 취소 지원 |

Place: {id,name,category,region,address,tags[],description,visit,website,image,source,sourceId,demo,active}. 검색 결과는 matchPercent(nullable),matchedTags[],similarity,reason 추가. promotion은 promotionLabel/promotionDemo 추가. 비용·좌표 미확보. `data/processed/bundle.json` {version,payload}에서 payload는 UTF-8 JSON 문자열, version은 정확한 payload SHA256; payload.items/vocabulary/idf/vectors/tokenizer 포함, 벡터는 어휘 위치→L2 정규화 값.

## v2 additions (demo-only commerce and recovery)
- GET /api/places/:id includes offer (null on real catalogue or MySQL); fictional offer has price, partner, payment type, kind, policy.
- GET /api/slots?id=...&date=YYYY-MM-DD: fictional availability.
- GET/POST /api/preferences (auth): {tags,enabled}; known tags only, up to 30. MySQL requires reviewed 002 preferences table.
- POST /api/recovery/request {kind: id|password,email,id?}: demo token and visible demo code; only @example.test; no real emails.
- POST /api/recovery/finish {token,code,password?}: demo ID or reset; token expires in 5 min, 5 attempts, old sessions invalidated.
- GET /api/transactions (auth): own records only. POST {placeId,date?,time?,quantity,accept,requestId} returns simulated paid pending transaction. Amount server-calculated, request ID idempotent. Real content not eligible.
- POST /api/transactions/action {id,action}: auth, ownership, state checked. `confirm|reject|cancel|complete|settle`. Partner actions explicitly demo, no actual partner permissions or payment network. MySQL commerce disabled until schema and operational review.
