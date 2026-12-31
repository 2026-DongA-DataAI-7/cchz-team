import {randomUUID} from 'node:crypto';
import {activePrefs,preserveInactive,tagIds} from '../tags/index.js';
import {db,mode,transaction,memberSQL} from '../../infrastructure/db.js';
import {record} from '../../infrastructure/kept.js';
import {fail} from '../identity/index.js';
// The wording a member answers now. Raise it with YES in apps/web/src/shared/consent.js when the purpose changes.
export const CONSENT_VERSION=3;
// Wordings that covered statistics. A later wording joins this list only if it covers them too.
export const STATS_VERSIONS=[3];
const REFRESH="화면을 새로고침한 후 다시 저장해 주세요.";
const memory=new Map();
// 동의가 바뀔 때마다 서버가 올리는 번호. 앞부분은 서버를 켤 때마다 새로 정한다. 시계는 쓰지 않는다.
// log는 최근 변경을 만든 요청들이다.
// MySQL에서는 동의와 같은 거래로 app_record에 저장하므로 서버를 다시 켜도 번호가 이어진다.
const EPOCH=mode==="mysql"?"db":randomUUID().slice(0,8),changes=new Map(),KEPT=20,KIND="consent_change";
const remembered=id=>changes.get(id)||{n:0,log:[]};
async function changeOf(id,c=db){
  if(!db)return remembered(id);
  const [[r]]=await c.execute("SELECT record_data data FROM app_record WHERE record_kind=? AND record_key=?",[KIND,id]);
  return r?.data||{n:0,log:[]};
}
const revisionOf=async id=>EPOCH+"."+(await changeOf(id)).n;
async function raise(id,ask,{n,log},c){
  const next={n:n+1,log:[ask,...log].slice(0,KEPT)};
  if(!c)return changes.set(id,next);
  await record(KIND).save(c,id,next);
}
// base 뒤로 일어난 변경을 화면이 모두 알고 있었는지 본다. 하나라도 모르면 다른 곳에서 정한 것이다.
function aware({n,log},base,asks=[]){
  const [epoch,from]=base.split("."),count=n-Number(from);
  return epoch===EPOCH&&count>=0&&count<=log.length&&log.slice(0,count).every(ask=>ask&&asks.includes(ask));
}
const token=x=>typeof x==="string"&&x.length<=60;
const blank=()=>({tags:[],enabled:false,version:null,since:null});
// Memory mode only. SQL mode checks the same condition inside each write.
export const consented=id=>{const m=memory.get(id);return !!m?.enabled&&m.version===CONSENT_VERSION;};
async function read(id){
  if(!db)return memory.get(id)||blank();
  // Saved tags are read whether or not they may be used. Recommendations check enabled themselves.
  const [r]=await db.execute("SELECT m.interest_enabled enabled,m.interest_version version,t.tag_name name FROM `member` m LEFT JOIN member_interest mi USING(member_id) LEFT JOIN tag t ON t.tag_id=mi.tag_id AND t.use_yn='Y' WHERE m.service_id=?",[id]);
  return {enabled:!!r[0]?.enabled,version:r[0]?.version==null?null:Number(r[0].version),tags:r.map(x=>x.name).filter(Boolean)};
}
// answered tells the page whether this account has replied to the current wording at all.
export async function preferences(id){
  // 번호를 먼저 읽는다. 나중에 읽으면 그 사이 다른 기기가 거둔 동의를 이 화면이 이미 본 것처럼 되어 다시 켤 수 있다.
  const revision=await revisionOf(id),{tags,enabled,version}=await read(id),answered=version===CONSENT_VERSION;
  return {tags:activePrefs(tags),enabled:enabled&&answered,answered,revision};
}
async function lockMember(c,id){
  const [[m]]=await c.execute("SELECT member_id,interest_enabled enabled,interest_version version FROM `member` WHERE service_id=? AND account_status='active' FOR UPDATE",[id]);
  if(!m)fail("로그인이 필요합니다.",401);
  return m;
}
// Tags only. An older page sends enabled too, and it cannot be told apart from a refusal.
export async function saveTags(id,b){
  if(Object.hasOwn(b,"enabled"))fail(REFRESH,409);
  if(!Array.isArray(b.tags)||b.tags.length>30)fail('태그는 최대 30개');
  const active=activePrefs(b.tags);
  if(db)await transaction(async c=>{
    await lockMember(c,id);
    await c.execute(`DELETE mi FROM member_interest mi JOIN tag t USING(tag_id) WHERE mi.member_id=${memberSQL} AND t.use_yn='Y'`,[id]);
    for(const name of active)await c.execute(`INSERT INTO member_interest(member_id,tag_id) SELECT ${memberSQL},tag_id FROM tag WHERE tag_name=? AND use_yn='Y'`,[id,name]);
  });else{
    const old=memory.get(id)||blank();
    memory.set(id,{...old,tags:tagIds([...active,...preserveInactive(old.tags)])});
  }
  return preferences(id);
}
// The only place where consent changes. Repeating a yes keeps the time of the first one.
export async function saveConsent(id,b){
  if(typeof b.enabled!=="boolean")fail("맞춤 추천 사용 여부를 확인해 주세요.");
  // A yes counts only for the wording that was shown. A refusal is never turned away.
  const current=b.version===CONSENT_VERSION;
  // 번호 없는 켜기는 예전 화면이 보낸 것이다. 무엇을 보고 눌렀는지 알 수 없어 받지 않는다.
  if(b.enabled&&(!current||b.base===undefined))fail(REFRESH,409);
  const version=current?CONSENT_VERSION:null;
  if(b.base!==undefined&&!token(b.base)||b.ask!==undefined&&!token(b.ask)||b.asks!==undefined&&!(Array.isArray(b.asks)&&b.asks.length<=20&&b.asks.every(token)))
    fail("맞춤 추천 사용 여부를 확인해 주세요.");
  // 켜기는 화면이 본 번호를 함께 보낸다.
  // 방금 누른 끄기는 번호 없이 보내고 항상 적용한다. 나중에 다시 보내는 끄기는 번호를 보낸다.
  const check=known=>{if(b.base!==undefined&&!aware(known,b.base,b.asks))fail("다른 곳에서 설정이 바뀌었어요. 다시 선택해 주세요.",409);};
  // 이미 처리한 요청이 뒤늦게 한 번 더 도착했다.
  const known=await changeOf(id);
  if(b.ask&&known.log.includes(b.ask))return preferences(id);
  if(db)await transaction(async c=>{
    // 잠금을 얻은 뒤의 번호와 견줘야 기다리는 동안 바뀐 것을 안다.
    const m=await lockMember(c,id),latest=await changeOf(id,c);
    check(latest);
    if(!b.enabled){
      await c.execute("UPDATE `member` SET interest_enabled=0,interest_version=?,interest_consented_at=NULL WHERE member_id=?",[version,m.member_id]);
      // The row lock above makes a write that is still running finish first, so it is deleted here as well.
      await c.execute("DELETE FROM activity_event WHERE member_id=?",[m.member_id]);
    }else if(!m.enabled||Number(m.version)!==CONSENT_VERSION)
      await c.execute("UPDATE `member` SET interest_enabled=1,interest_version=?,interest_consented_at=NOW(3) WHERE member_id=?",[CONSENT_VERSION,m.member_id]);
    await raise(id,b.ask||null,latest,c);
  });else{
    const latest=remembered(id);
    check(latest);
    const old=memory.get(id)||blank();
    if(!b.enabled)memory.set(id,{...old,enabled:false,version,since:null});
    else if(!consented(id))memory.set(id,{...old,enabled:true,version,since:Date.now()});
    raise(id,b.ask||null,latest);
  }
  return preferences(id);
}
// Memory mode only: when the consent that is valid now was given.
export const consentedSince=id=>consented(id)?memory.get(id).since:null;
export const clearPreferences=id=>{memory.delete(id);changes.delete(id);};
