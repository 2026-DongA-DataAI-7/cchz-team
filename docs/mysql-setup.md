# MySQL 서버 켜기 (v5.0.0)

MySQL 8.0.16 이상에 v4.9.15 구조와 자료가 들어 있는 상태에서 시작한다. 순서대로 한 번씩만 하면 된다.

## 1. 백업
MySQL Workbench의 Data Export나 아래 명령으로 DB 전체를 저장한다.

```sh
mysqldump --single-transaction --set-gtid-purged=OFF --triggers --hex-blob -u root -p DB이름 > nadeuri_backup.sql
```

## 2. 표 두 개 더하기
`database/migrations/migrate_v4.9.15_to_v5.0.0.sql`을 처음부터 끝까지 실행한다. 빈 표 `app_record`와 `app_photo`를 더하고 기존 표는 바꾸지 않는다. 빈 DB를 새로 만들 때는 이 파일 대신 `database/nadeuri_v5.0.0_schema.sql`만 쓴다.

마지막 결과가 `OK`면 끝난 것이다. 중간에 멈췄으면 같은 파일을 처음부터 다시 실행한다. 이미 만든 표는 그대로 두고 없는 표만 만든다. `CHECK`가 나오면 이름이 같고 구조가 다른 표가 이미 있다는 뜻이다. 서버를 켜거나 표를 지우지 말고 누가 만든 표인지부터 확인한다. 5.0.0 서버를 한 번이라도 켠 뒤에는 `rollback_v5.0.0_to_v4.9.15.sql`로 되돌리지 않는다. 회원의 일정 원문이 지워진다.

## 3. 장소 공개하기
넣은 자료는 모두 비공개(draft)라서 그대로 켜면 장소가 0곳이다. 승인한 목록에 있는 곳만 공개한다. 5번까지 마치고 서버를 끈 상태에서, 프로젝트 폴더의 명령 창에 아래를 차례로 넣는다. 목록에는 실제 장소가 들어 있으므로 Git에 넣지 않는다(`data/local`은 Git에서 빠져 있다).

```sh
npm run db:publish -- --candidates data/local/approved.csv
npm run db:publish -- --approved data/local/approved.csv
npm run db:publish -- --approved data/local/approved.csv --apply 확인번호
```

1. 첫 명령은 후보를 CSV로 적는다. 열어서 공개하지 않을 줄을 지우고 저장한다. 남긴 목록이 승인한 목록이다.
2. 둘째 명령은 목록과 DB를 견주어 새로 공개할 곳의 수와 확인 번호를 보여 준다. 추천 허용이 꺼져 있어 공개해도 화면에 나오지 않을 곳의 수도 보여 준다. DB는 바꾸지 않는다. DB에 없거나 공개할 수 없는 곳이 있으면 멈춘다.
3. 셋째 명령은 목록과 DB가 번호를 받았을 때 그대로일 때만 공개한다. 확인 번호는 받은 DB에서만 쓸 수 있다. 시험 DB에서 받은 번호로 다른 DB를 바꿀 수 없고, 그 사이 DB가 달라졌으면 번호 없이 다시 실행해 새 번호를 받는다. 하나라도 어긋나면 모두 되돌린다. 추천 허용은 바꾸지 않는다. 공개한 목록은 `audit_log`에 남는다.
4. 추천 허용은 따로 승인한 목록으로 켠다. 같은 목록을 써도 되지만 확인 번호가 다르다. 공개되지 않은 곳이 있으면 멈추고, 축제는 관리자가 기간을 정할 때 열리므로 그대로 둔다.
   ```sh
   npm run db:publish -- --recommend data/local/approved.csv
   npm run db:publish -- --recommend data/local/approved.csv --apply 확인번호
   ```

자료를 넣거나 한꺼번에 공개한 직후에는 MySQL이 표의 크기를 아직 몰라 서버가 켜지는 데 20초쯤 걸릴 수 있다. 조금 지나면 저절로 빨라지고, 바로 줄이려면 관리 계정으로 아래를 한 번 실행한다. 자료는 바뀌지 않는다.

```sql
ANALYZE TABLE content, content_detail, content_image, content_tag, content_event, tag, category, source, booking_offer;
```

이미 다른 방법으로 공개했으면 둘째 명령으로 목록에 없는 곳이 공개됐는지 확인한다. 사진 권리와 자료 검토는 이 명령이 대신하지 않는다.

## 4. 앱 전용 DB 계정
root 대신 아래 권한만 있는 계정을 쓴다. 비밀번호는 직접 정한다.

```sql
CREATE USER 'nadeuri'@'localhost' IDENTIFIED BY '직접 정한 비밀번호';
GRANT SELECT, INSERT, UPDATE, DELETE ON DB이름.* TO 'nadeuri'@'localhost';
```

## 5. .env 채우기
`.env.example`을 `.env`로 복사하고 아래 줄을 채운다. `.env`는 Git에 올리지 않는다. `BOOKING_OPEN`은 0으로 둔다. 실제 결제가 없어 새 예약을 닫아 둔 것이다.

|이름|값|
|---|---|
|DB_MODE|mysql|
|DB_HOST, DB_PORT|127.0.0.1과 MySQL 포트(보통 3306)|
|DB_NAME, DB_USER, DB_PASSWORD|DB 이름과 4번의 계정|
|PHONE_HASH_SECRET|32자 넘는 임의의 글자. 한 번 정하면 바꾸지 않는다. 바꾸면 같은 번호로 두 번 가입하는 것을 막지 못한다.|
|OCTOMO_API_KEY|문자 인증 키. 없으면 회원가입을 할 수 없다.|

## 6. 사진
장소 사진은 Git에 없다. 받아 둔 사진 폴더의 숫자 폴더(1, 2, 3 …)를 `apps/web/public/assets/places/` 아래에 둔다. DB의 `assets/3/558.jpg`가 `apps/web/public/assets/places/3/558.jpg`와 맞는다. 없는 사진은 그림 자리로 나온다. 사용 허락을 확인하지 못한 사진은 `NODE_ENV=production`에서 나오지 않는다.

## 7. 관리자 만들고 켜기
Windows에서는 명령 창에서 `START_SERVER.bat admin`을 실행해 최고 관리자(showmethemoney)의 비밀번호를 정하고, 다음부터 `START_SERVER.bat`를 두 번 눌러 켠다. 처음 한 번은 MySQL 연결 도구(mysql2)를 내려받는다. 다른 환경에서는 아래와 같다.

```sh
npm install
npm run admin:create
node --env-file=.env apps/api/src/server.js
```

비밀번호를 잊었으면 서버를 끄고 같은 명령으로 다시 정한다.

## 회원 정지와 관리자 지정
평소에는 관리자 화면(/admin)의 회원 관리에서 한다. 화면을 쓸 수 없으면 서버가 켜진 채로 서버 컴퓨터에서 아래 명령을 쓴다. 관리자 아이디와 비밀번호를 물어본 뒤, 켜져 있는 서버에서 화면과 같은 기능을 실행한다.

```sh
npm run member -- suspend 아이디 사유
npm run member -- resume 아이디
npm run member -- role 아이디 admin
```

- 정지하면 그 회원의 로그인이 바로 모두 끊기고 새로 로그인할 수 없다. 정지를 풀어도 전에 한 로그인은 되살아나지 않는다.
- `role`은 최고 관리자만 쓴다. `admin`은 관리자로 지정하고 `member`는 해제한다. 사업자 계정은 바꿀 수 없다.
- 저장하지 못하면 "바꾸지 못했습니다"로 끝나고 아무것도 바뀌지 않는다. 다시 실행한다.
- 서버가 8765가 아닌 포트에 켜져 있으면 끝에 `--port=번호`를 붙인다. npm이 없으면 `node --env-file=.env scripts/member.js suspend 아이디 사유`처럼 쓴다.
- 최고 관리자 비밀번호를 잊었으면 서버를 끄고 `npm run admin:create`로 다시 정한 뒤 쓴다.

## 켜지지 않을 때
|안내|할 일|
|---|---|
|DB를 5.0.0으로 올려야 합니다|2번을 실행한다.|
|이 DB를 쓰는 서버가 이미 켜져 있습니다|먼저 켠 창을 닫는다. 한 DB에는 서버를 하나만 켠다.|
|ER_ACCESS_DENIED_ERROR|DB_USER, DB_PASSWORD를 확인한다.|
|PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED|다른 컴퓨터의 MySQL이면 나온다. 지금은 같은 컴퓨터(DB_HOST=127.0.0.1)만 지원한다.|
|ECONNREFUSED|MySQL이 켜져 있는지, DB_PORT가 맞는지 확인한다.|

## 알아 둘 것
- 서버가 켜진 동안 회원, 가게, 태그 표를 Workbench에서 직접 고치지 않는다. 서버가 들고 있는 값으로 다시 덮일 수 있고, 직접 고친 회원의 로그인은 끊기지 않는다. 회원 정지와 관리자 지정은 위의 "회원 정지와 관리자 지정"대로 한다. 장소 표(content, content_detail, content_image, content_tag, content_event)를 고친 것은 1분 안에 읽는다.
- 인증 메일을 보내는 기능은 아직 없다. 내 컴퓨터에서 켠 서버는 확인 주소를 화면에 보여 주고, `NODE_ENV=production`에서는 가입과 비밀번호 찾기를 막는다.
- 결제는 시연이다. 돈이 오가지 않는다.
- 서버는 이 컴퓨터(127.0.0.1)에서만 열린다.
