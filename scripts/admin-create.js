// 최고 관리자 계정을 만들거나 비밀번호를 바꾼다. 비밀번호는 직접 입력하고 해시만 DB에 남긴다.
import {randomBytes,randomInt,randomUUID,scryptSync} from "node:crypto";
import {ask} from "./ask.js";
const LOGIN="showmethemoney";
const stop=message=>{console.error(message);process.exit(1);};
if(process.env.DB_MODE!=="mysql")stop(".env의 DB_MODE를 mysql로 바꾼 뒤 실행하세요.");
const database=await import("../apps/api/src/infrastructure/db.js");
try{
  await database.connect();
  const pool=database.db;
  const [[old]]=await pool.query("SELECT member_id id,role FROM `member` WHERE login_id=?",[LOGIN]);
  if(old&&old.role!=="root")stop("같은 아이디의 일반 회원이 있어 만들 수 없습니다.");
  console.log(old?"최고 관리자가 이미 있습니다. 새 비밀번호로 바꿉니다.":"최고 관리자를 만듭니다. 아이디는 "+LOGIN+"입니다.");
  const password=await ask("새 비밀번호(영문과 숫자를 넣어 8~64자, 입력해도 보이지 않음): ");
  if(password.length<8||password.length>64||!/[a-zA-Z]/.test(password)||!/[0-9]/.test(password))stop("영문과 숫자를 넣어 8~64자로 정해 주세요.");
  if(await ask("한 번 더: ")!==password)stop("두 비밀번호가 다릅니다. 다시 실행해 주세요.");
  const salt=randomBytes(16).toString("hex"),hash=scryptSync(password,salt,64).toString("hex");
  // 비밀번호를 바꾸는 일과 인증 번호를 올리는 일은 함께 되거나 함께 안 된다. 번호가 오르면 전에 로그인한 화면은 로그인 기록이 남아 있어도 쓸 수 없다.
  if(old)await database.transaction(async c=>{
    await c.execute("UPDATE `member` SET password_hash=?,password_salt=?,account_status='active' WHERE member_id=?",[hash,salt,old.id]);
    await c.execute(`INSERT INTO app_record(record_kind,record_key,record_data) SELECT 'member',service_id,JSON_OBJECT('auth',1) FROM \`member\` WHERE member_id=?
      ON DUPLICATE KEY UPDATE record_data=JSON_SET(record_data,'$.auth',CAST(COALESCE(JSON_EXTRACT(record_data,'$.auth'),0) AS UNSIGNED)+1)`,[old.id]);
  });
  else await pool.execute("INSERT INTO `member`(service_id,login_id,password_hash,password_salt,nickname,nickname_code,role,account_status) VALUES(?,?,?,?,?,?,'root','active')",
    [randomUUID(),LOGIN,hash,salt,"최고 관리자",String(randomInt(10000)).padStart(4,"0")]);
  console.log("저장했습니다. npm start로 서버를 켜고 /admin에서 로그인하세요.");
  process.exit(0);
}catch(e){stop(/[가-힣]/.test(e.message)?e.message:"DB 작업에 실패했습니다. "+(e.code||""));}
