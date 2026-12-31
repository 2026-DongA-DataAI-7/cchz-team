# v3 API 추가·변경
`POST /api/guest/request {email}` → demo code/token; `POST /api/guest/verify {token,code}` → guest token (X-Guest-Token).
`GET /api/slots?id=...&date=YYYY-MM-DD` → time/capacity/remaining (고객용).
`POST /api/booking/hold {placeId,date,time,quantity,accept,requestId}` → hold id, amount(KRW), expires(ms); `POST /api/booking/pay {id}` → confirmed record. `POST /api/booking/release {id}` → release. 회원 cookie 또는 비회원 토큰 필요.
`GET /api/transactions` → 본인 예약만. `POST /api/transactions/action {id,action:"cancel"}` → 가상 환불. 고객은 사업자 승인/완료/정산 불가.
`POST /api/partner/demo-login` → local demo token (X-Partner-Token), demo-g2 scoped. `GET /api/partner/day?date=...` → offer/slots/reservations. `POST /api/partner/adjust {date,time,action:"block"|"unblock"|"capacity",quantity}`. `POST /api/partner/settings {type,capacity,unitPrice,minMinutes,maxMinutes,prepMinutes,start,end,times}`. `POST /api/partner/complete {id,status:"completed"|"no_show"}`. 기존 예약·결제 대기·차단과 충돌하는 변경을 거부. GET /api/booking/availability?id=...&date=... 는 고객용 상품과 잔여석을 함께 반환. 모든 사업자 동작은 가상 사업장만 지원.
`POST /api/search` 기존 규격 유지, 영·일 사전 alias 추가. `POST /api/assistant {q,lang}` 내부 검색을 기본으로 하며 FastAPI 연결은 선택 사항이다.
