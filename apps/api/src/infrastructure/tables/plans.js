// 회원의 일정. 화면이 쓰는 원문은 app_record에, 장소와 시각은 travel_plan과 travel_plan_item에 함께 적는다.
import {randomUUID} from "node:crypto";
import {db,transaction} from "../db.js";
import {fail} from "../fail.js";
export const DRAFT="작성 중인 일정";
const LIMIT=100,put="INSERT INTO app_record(record_kind,record_key,record_data) VALUES(?,?,?) ON DUPLICATE KEY UPDATE record_data=VALUES(record_data)";
const LENGTH={"반나절":["half_day",0],"당일치기":["day",0],"1박 2일":["overnight",1]};
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const day=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||"")&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x?x:null;
function checked(p){
  if(!plain(p)||!Array.isArray(p.days)||p.days.length>31||p.days.some(d=>!Array.isArray(d)||d.length>200||d.some(id=>typeof id!=="string"||id.length>100)))fail("일정 형식을 확인해 주세요.");
  return p;
}
const lock=async(c,owner)=>(await c.execute("SELECT member_id id FROM `member` WHERE service_id=? AND account_status='active' FOR UPDATE",[owner]))[0][0];
const NAMES={half_day:"반나절",day:"당일치기"};
// 5.0.0 전에 표에만 적힌 일정이 있으면 원문을 만들어 첫 저장이 지우지 않게 한다. 회원을 잠근 거래 안에서 부른다.
async function adoptOld(owner,member,c){
  const [old]=await c.execute("SELECT plan_id id,plan_name name,mode,nights,DATE_FORMAT(start_date,'%Y-%m-%d') start,plan_length length,party_size party,updated_at at FROM travel_plan WHERE member_id=? ORDER BY updated_at DESC,plan_id",[member]);
  if(!old.length)return;
  const [stops]=await c.execute("SELECT i.plan_id plan,p.service_id place,i.day_no day,TIME_FORMAT(i.visit_time,'%H:%i') time,i.stay_minutes minutes FROM travel_plan_item i JOIN travel_plan t USING(plan_id) JOIN content p ON p.content_id=i.content_id WHERE t.member_id=? ORDER BY i.plan_id,i.day_no,i.sort_order",[member]);
  const saved=[];
  for(const o of old){
    const nights=Number(o.nights),days=Array.from({length:nights+1},()=>[]),stopSettings=days.map(()=>({}));
    for(const s of stops){
      if(s.plan!==o.id||!days[s.day-1])continue;
      days[s.day-1].push(s.place);
      if(s.time||s.minutes!=null)stopSettings[s.day-1][s.place]={...(s.time?{time:s.time}:{}),...(s.minutes!=null?{minutes:Number(s.minutes)}:{})};
    }
    const key=owner+"/"+randomUUID();
    await c.execute(put,["plan",key,JSON.stringify({name:o.name,region:"전체",start:o.start||"",length:NAMES[o.length]||(nights===1?"1박 2일":"연박"),nights,mode:o.mode,party:Number(o.party),days,stopSettings,savedAt:new Date(o.at).toISOString()})]);
    await c.execute("UPDATE travel_plan SET service_id=?,updated_at=updated_at WHERE plan_id=?",[key,o.id]);
    saved.push(key);
  }
  await c.execute(put,["plans",owner,JSON.stringify({rev:1,current:null,saved})]);
}
// base는 이 기기가 마지막으로 받은 번호다. 다르면 다른 기기가 먼저 저장한 것이다.
export async function readPlans(owner){
  const now=await read(owner);
  if(now.rev)return now;
  const [[old]]=await db.execute("SELECT 1 FROM travel_plan p JOIN `member` m USING(member_id) WHERE m.service_id=? LIMIT 1",[owner]);
  if(!old)return now;
  return transaction(async c=>{
    const m=await lock(c,owner);
    if(m&&!(await read(owner,c)).rev)await adoptOld(owner,m.id,c);
    return read(owner,c);
  },owner);
}
// 번호와 일정을 한 번에 읽는다. 나눠 읽으면 그 사이 다른 기기가 저장했을 때 옛 번호에 빈 일정이 붙어, 받은 기기가 자기 일정을 지운다.
async function read(owner,c=db){
  const [rows]=await c.execute("SELECT record_kind kind,record_key k,record_data d FROM app_record WHERE record_kind='plans' AND record_key=? OR record_kind='plan' AND LEFT(record_key,?)=?",[owner,owner.length+1,owner+"/"]);
  const head=rows.find(r=>r.kind==="plans");
  if(!head)return {rev:0,current:null,saved:[]};
  const by=new Map(rows.filter(r=>r!==head).map(r=>[r.k,r.d]));
  return {rev:head.d.rev,current:by.get(head.d.current)||null,saved:head.d.saved.map(k=>by.get(k)).filter(Boolean)};
}
async function store(c,member,key,name,p){
  const [kind,fixed]=LENGTH[p.length]||["overnight",null],nights=fixed??Math.min(30,Math.max(1,p.days.length-1));
  const [r]=await c.execute("INSERT INTO travel_plan(member_id,service_id,plan_name,mode,nights,start_date,plan_length,party_size) VALUES(?,?,?,?,?,?,?,?)",
    [member,key,name,["car","walk","publictraffic","bicycle"].includes(p.mode)?p.mode:"car",nights,day(p.start),kind,Math.min(1000,Math.max(1,Math.floor(Number(p.party))||1))]);
  const stops=[];
  for(const [i,ids] of p.days.slice(0,nights+1).entries()){
    const settings=plain(p.stopSettings?.[i])?p.stopSettings[i]:{};
    for(const [n,id] of ids.entries()){
      const x=plain(settings[id])?settings[id]:{},minutes=Number(x.minutes);
      stops.push([id,i+1,n+1,/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time||"")?x.time:null,Number.isInteger(minutes)&&minutes>=1&&minutes<=1440?minutes:null]);
    }
  }
  // 자료에서 빠진 장소는 원문에만 남는다.
  if(stops.length)await c.execute(`INSERT INTO travel_plan_item(plan_id,content_id,day_no,sort_order,visit_time,stay_minutes) SELECT ?,p.content_id,x.day_no,x.sort_order,x.visit_time,x.stay_minutes
    FROM JSON_TABLE(CAST(? AS JSON),'$[*]' COLUMNS(id VARCHAR(100) PATH '$[0]',day_no INT PATH '$[1]',sort_order INT PATH '$[2]',visit_time VARCHAR(5) PATH '$[3]',stay_minutes INT PATH '$[4]')) x
    JOIN content p ON p.service_id=x.id COLLATE utf8mb4_0900_ai_ci`,[r.insertId,JSON.stringify(stops)]);
}
export function savePlans(owner,b){
  if(!Number.isInteger(b.base)||!Array.isArray(b.saved)||b.saved.length>LIMIT)fail(b.saved?.length>LIMIT?"일정은 100개까지 저장할 수 있어요.":"일정 형식을 확인해 주세요.");
  const saved=b.saved.map(checked),names=saved.map(p=>p.name),current=b.current==null?null:checked(b.current);
  if(names.some(n=>typeof n!=="string"||!n.trim()||n.length>50)||new Set(names).size<names.length)fail("일정 이름을 확인해 주세요.");
  return transaction(async c=>{
    const m=await lock(c,owner);
    if(!m)fail("로그인이 필요합니다.",401);
    let now=await read(owner,c);
    if(!now.rev){
      await adoptOld(owner,m.id,c);
      now=await read(owner,c);
    }
    if(now.rev!==b.base)return {conflict:true,...now};
    await c.execute("DELETE i FROM travel_plan_item i JOIN travel_plan p USING(plan_id) WHERE p.member_id=?",[m.id]);
    await c.execute("DELETE FROM travel_plan WHERE member_id=?",[m.id]);
    await c.execute("DELETE FROM app_record WHERE record_kind='plan' AND LEFT(record_key,?)=?",[owner.length+1,owner+"/"]);
    // MySQL은 대소문자와 끝 공백이 다른 이름을 같게 볼 수 있어 표의 이름만 번호를 붙여 나눈다.
    const used=new Set([DRAFT.toLowerCase()]),keys=[];
    const unique=name=>{
      let label=name.trim();
      for(let i=2;used.has(label.normalize("NFKC").toLowerCase());i++)label=name.trim().slice(0,44)+" ("+i+")";
      used.add(label.normalize("NFKC").toLowerCase());
      return label;
    };
    const add=async(name,p)=>{
      const key=owner+"/"+randomUUID();
      await c.execute(put,["plan",key,JSON.stringify(p)]);
      await store(c,m.id,key,name,p);
      return key;
    };
    const head=current&&await add(DRAFT,current);
    for(const p of saved)keys.push(await add(unique(p.name),p));
    const rev=now.rev+1;
    await c.execute(put,["plans",owner,JSON.stringify({rev,current:head,saved:keys})]);
    return {rev};
  },owner);
}
