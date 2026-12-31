// 회원이 나들이 지도에서 연 조각과 그 기록. 계급과 칭호는 조각으로 계산하므로 저장하지 않는다.
// 지금은 홈페이지의 미리보기(preview)만 만든다. 3시간 머문 조각(stay)은 휴대폰 앱이 생기면 별도 경로로 넣는다.
import {db,transaction} from "../../infrastructure/db.js";
import {fail} from "../identity/index.js";
import {AREAS} from "../../../../web/src/features/scratch/areas.js";
const known=new Set(AREAS.map(a=>a.key)),memory=new Map(),logs=new Map();
export const LOG_LIMIT=500;
const COLUMNS="member_area_log(member_id,area_key,action,open_method)";
// 메모리 서버의 기록. 관리자에게 보여 주는 만큼만 둔다.
function note(owner,action,keys){
  const at=new Date().toISOString(),rows=keys.map(area=>({area,action,method:"preview",at}));
  logs.set(owner,[...rows.reverse(),...(logs.get(owner)||[])].slice(0,LOG_LIMIT+1));
}
// 회원 행을 잠가 진행 중인 탈퇴 뒤에 기록이 다시 생기지 않게 한다. 한 회원의 변경도 차례로 처리한다.
const change=(owner,work)=>transaction(async c=>{
  const [[m]]=await c.execute("SELECT member_id FROM `member` WHERE service_id=? AND account_status='active' FOR UPDATE",[owner]);
  if(!m)fail("로그인이 필요합니다.",401);
  await work(c,m.member_id);
});
export async function openedAreas(owner){
  if(!db)return [...(memory.get(owner)||[])];
  const [rows]=await db.execute("SELECT a.area_key areaKey FROM member_area a JOIN `member` m USING(member_id) WHERE m.service_id=? ORDER BY a.opened_at,a.area_key",[owner]);
  // 목록에서 빠진 조각은 지우지 않고 보여 주지만 않는다.
  return rows.map(r=>r.areaKey).filter(k=>known.has(k));
}
// 이미 연 조각은 처음 연 시각과 방법을 그대로 두고 기록도 남기지 않는다.
// 한 번에 하나만 받아 연 시각이 곧 담은 순서가 되게 한다.
export async function openArea(owner,key){
  if(!known.has(key))fail("지역을 확인해 주세요.");
  if(!db){
    const mine=memory.get(owner)||new Set();
    if(mine.has(key))return;
    memory.set(owner,mine.add(key));
    note(owner,"open",[key]);
    return;
  }
  await change(owner,async(c,id)=>{
    const [had]=await c.execute("SELECT 1 FROM member_area WHERE member_id=? AND area_key=?",[id,key]);
    if(had.length)return;
    await c.execute("INSERT INTO member_area(member_id,area_key,open_method) VALUES (?,?,'preview')",[id,key]);
    await c.execute(`INSERT INTO ${COLUMNS} VALUES (?,?,'open','preview')`,[id,key]);
  });
}
// 미리보기로 연 조각만 지운다. 실제로 머물러 연 조각과 모든 기록은 남긴다.
export async function clearPreview(owner){
  if(!db){
    note(owner,"clear",[...(memory.get(owner)||[])]);
    memory.delete(owner);
    return;
  }
  await change(owner,async(c,id)=>{
    await c.execute(`INSERT INTO ${COLUMNS} SELECT member_id,area_key,'clear',open_method FROM member_area WHERE member_id=? AND open_method='preview' ORDER BY opened_at,area_key`,[id]);
    await c.execute("DELETE FROM member_area WHERE member_id=? AND open_method='preview'",[id]);
  });
}
// 관리자가 계정을 확인할 때 보는 기록. 최근 것부터이고, more는 더 오래된 기록이 있다는 뜻이다.
export async function areaLog(owner){
  let rows=logs.get(owner)||[];
  if(db){
    [rows]=await db.query("SELECT l.area_key area,l.action,l.open_method method,l.created_at at FROM member_area_log l JOIN `member` m USING(member_id) WHERE m.service_id=? ORDER BY l.log_id DESC LIMIT ?",[owner,LOG_LIMIT+1]);
    rows=rows.map(r=>({...r,at:r.at.toISOString()}));
  }
  return {rows:rows.slice(0,LOG_LIMIT),more:rows.length>LOG_LIMIT};
}
export function forgetAreas(owner){
  memory.delete(owner);
  logs.delete(owner);
}
