// 회원, 약관 동의, 사업자 정보, 알림 설정.
import {memberSQL} from "../db.js";
const date=x=>x?new Date(x):null,iso=x=>x?new Date(x).toISOString():undefined;
const day=x=>typeof x==="string"?x.slice(0,10):new Date(x).toISOString().slice(0,10);
const group=(rows,key)=>rows.reduce((map,r)=>map.set(r[key],[...(map.get(r[key])||[]),r]),new Map());
// 표에 자리가 없는 값
// auth는 인증 번호, blocked는 정지한 때와 사유다. 회원과 같은 저장에 남는다.
const EXTRA=["device","link","sent","count","nicknameAt","updated","auth","blocked","badge","honor"];
const drop=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined&&v!==null));
// 탈퇴하면 함께 지우는 개인 기록. 예약과 주문은 남긴다.
const PERSONAL=["activity_event","recommendation_feedback","member_interest","favorite","member_area","member_area_log","notification_setting"];
async function load(c){
  const [people]=await c.query("SELECT * FROM `member` WHERE account_status<>'withdrawn' ORDER BY member_id");
  const [consents]=await c.query("SELECT * FROM member_consent ORDER BY consent_id");
  const [shops]=await c.query("SELECT *,DATE_FORMAT(opened_on,'%Y-%m-%d') opened FROM business");
  const [flags]=await c.query("SELECT member_id,notification_type,enabled FROM notification_setting");
  const [extras]=await c.query("SELECT record_key id,record_data data FROM app_record WHERE record_kind='member'");
  const agreed=group(consents,"member_id"),shop=group(shops,"member_id"),flag=group(flags,"member_id"),extra=new Map(extras.map(x=>[x.id,x.data]));
  return people.map(m=>{
    const b=shop.get(m.member_id)?.[0],settings=flag.get(m.member_id);
    return [m.service_id,drop({
      id:m.service_id,loginId:m.login_id,email:m.email,role:m.role,status:m.account_status,created:iso(m.created_at),verified:iso(m.email_verified_at),
      nickname:m.nickname,tag:m.nickname_code??undefined,hash:m.password_hash,salt:m.password_salt,avatar:m.profile_image_ref,tint:m.avatar_type,lastLogin:iso(m.last_login_at),
      phoneVerified:!!m.phone_verified,phoneVerifiedAt:iso(m.phone_verified_at),phoneProvider:m.phone_provider,phoneMasked:m.phone_masked,phoneHash:m.phone_hash,
      consents:(agreed.get(m.member_id)||[]).map(x=>drop({at:iso(x.created_at),version:x.version,terms:x.terms_yn==null?null:!!x.terms_yn,privacy:x.privacy_yn==null?null:!!x.privacy_yn,marketing:!!x.marketing_yn})),
      biz:b&&{number:b.registration_no,company:b.company_name,representative:b.representative,opened:b.opened,address:b.address,sector:b.sector,...b.verification_data},
      rejection:b?.rejection_reason,
      alertSettings:settings&&Object.fromEntries(settings.map(x=>[x.notification_type,!!x.enabled])),
      ...extra.get(m.service_id),
    })];
  });
}
async function save(c,id,u,before){
  const fields={login_id:u.loginId,password_hash:u.hash,password_salt:u.salt,email:u.email??null,email_verified_at:date(u.verified),
    nickname:u.nickname,nickname_code:u.tag??null,role:u.role,account_status:u.status,profile_image_ref:u.avatar||null,avatar_type:u.tint||"neutral",last_login_at:date(u.lastLogin),
    phone_verified:u.phoneVerified===true,phone_verified_at:date(u.phoneVerifiedAt),phone_provider:u.phoneProvider??null,phone_masked:u.phoneMasked??null,phone_hash:u.phoneHash??null};
  const names=Object.keys(fields),values=Object.values(fields);
  if(before)await c.execute(`UPDATE \`member\` SET ${names.map(n=>n+"=?").join()} WHERE service_id=?`,[...values,id]);
  else await c.execute(`INSERT INTO \`member\`(service_id,created_at,${names.join()}) VALUES(?,?,${names.map(()=>"?").join()})`,[id,date(u.created),...values]);
  // 약관 동의 기록은 고치지 않고 뒤에 덧붙인다.
  for(const x of (u.consents||[]).slice(before?.consents?.length||0))
    await c.execute(`INSERT INTO member_consent(member_id,version,terms_yn,privacy_yn,marketing_yn,created_at) VALUES(${memberSQL},?,?,?,?,?)`,
      [id,x.version,x.terms??null,x.privacy??null,!!x.marketing,date(x.at)]);
  if(u.biz){
    const {number,company,representative,opened,address,sector,...check}=u.biz,decided=["active","rejected"].includes(u.status);
    const biz={registration_no:number,company_name:company,representative,opened_on:day(opened),address,sector,verification_data:JSON.stringify(check),
      rejection_reason:u.rejection??null},columns=Object.keys(biz);
    await c.execute(`INSERT INTO business(member_id,${columns.join()}) VALUES(${memberSQL},${columns.map(()=>"?").join()}) ON DUPLICATE KEY UPDATE ${columns.map(n=>n+"=VALUES("+n+")").join()}`,[id,...Object.values(biz)]);
    if(decided)await c.execute(`UPDATE business SET reviewed_at=COALESCE(reviewed_at,UTC_TIMESTAMP(3)) WHERE member_id=${memberSQL}`,[id]);
  }
  for(const [type,on] of Object.entries(u.alertSettings||{}))if(before?.alertSettings?.[type]!==on)
    await c.execute(`INSERT INTO notification_setting(member_id,notification_type,enabled) VALUES(${memberSQL},?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)`,[id,type,on]);
  await c.execute("INSERT INTO app_record(record_kind,record_key,record_data) VALUES('member',?,?) ON DUPLICATE KEY UPDATE record_data=VALUES(record_data)",
    [id,JSON.stringify(Object.fromEntries(EXTRA.filter(k=>u[k]!==undefined).map(k=>[k,u[k]])))]);
}
async function remove(c,id,before){
  const [[m]]=await c.execute("SELECT member_id id FROM `member` WHERE service_id=? FOR UPDATE",[id]);
  if(!m)return;
  await c.execute("DELETE i FROM travel_plan_item i JOIN travel_plan p USING(plan_id) WHERE p.member_id=?",[m.id]);
  for(const table of ["travel_plan",...PERSONAL])await c.execute(`DELETE FROM ${table} WHERE member_id=?`,[m.id]);
  await c.execute("DELETE FROM app_record WHERE record_kind='plan' AND LEFT(record_key,?)=?",[id.length+1,id+"/"]);
  await c.execute("DELETE FROM app_record WHERE record_kind IN ('member','plans','consent_change') AND record_key=?",[id]);
  // 이메일 인증을 마치지 않은 신청은 흔적 없이 지운다. 아이디와 사업자번호를 다시 쓸 수 있다.
  if(before.status==="pending"){
    for(const table of ["notification","member_consent","business","`member`"])await c.execute(`DELETE FROM ${table} WHERE member_id=?`,[m.id]);
    return;
  }
  // 탈퇴한 회원은 예약과 주문이 가리킬 줄만 남기고 개인정보를 비운다.
  await c.execute(`UPDATE \`member\` SET account_status='withdrawn',login_id=CONCAT('left-',member_id),password_hash='',password_salt='',email=NULL,email_verified_at=NULL,
    nickname='탈퇴회원',nickname_code=NULL,profile_image_ref=NULL,avatar_type='neutral',interest_enabled=0,interest_version=NULL,interest_consented_at=NULL,last_login_at=NULL,
    phone_verified=0,phone_verified_at=NULL,phone_provider=NULL,phone_masked=NULL,phone_hash=NULL WHERE member_id=?`,[m.id]);
}
export const members={load,save,remove};
