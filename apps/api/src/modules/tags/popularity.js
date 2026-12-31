// 여행 탐색에서 켠 태그를 세어 태그 목록의 순서를 정한다. 메모리 모드에서는 다시 켜면 사라지고, MySQL에서는 합계만 app_record에 남는다.
// 회원 번호, 접속 주소, 고른 시각, 쿠키는 집계에 넣지 않는다. 검색 결과와 개인 추천에는 쓰지 않는다.
import {createHash,randomBytes} from "node:crypto";
import {koreanDate,koreanMidnight} from "../../../../web/src/shared/koreanDate.js";
import {kept,isLive} from "../../infrastructure/kept.js";
import {POPULARITY} from "./popularityConfig.js";
const MINUTE=60000,DAY=24*60*MINUTE;
const before=(date,n)=>koreanDate(koreanMidnight(date)-n*DAY);
const add=(map,key)=>{const n=(map.get(key)||0)+1;map.set(key,n);return n;};
export function createPopularity({config=POPULARITY,now=Date.now,log=console.warn,changed=()=>{}}={}){
  // 남기는 집계. 날짜별 합계는 30일이 지나도 지우지 않는다.
  const totals=new Map(),days=new Map(),first=new Map(),suspicious=new Map();
  // 중복과 과도한 요청을 막는 상태. 확인값은 한국 날짜가 바뀌면, 접속 주소는 제한 시간이 지나면 버린다.
  let today="",salt,seen,guests;
  const recent=new Map(),paused=new Map();
  let ranking={slot:0,at:null,rows:[]},sample=false;
  // 날짜가 바뀌었거나 시간이 지난 상태를 버린다. 요청이 없어도 1분마다 부른다.
  function sweep(at=now()){
    const date=koreanDate(at);
    if(date!==today){today=date;salt=randomBytes(32);seen=new Set();guests=new Map();}
    for(const [ip,until] of paused)if(until<=at)paused.delete(ip);
    for(const [ip,times] of recent)if(times.at(-1)<=at-MINUTE)recent.delete(ip);
  }
  const mark=value=>createHash("sha256").update(salt).update(value).digest("base64url");
  // 요청이 너무 잦은 주소인지 본다. 인정되지 않는 요청도 센다.
  function crowded(ip,at){
    if(paused.has(ip))return true;
    const times=(recent.get(ip)||[]).filter(x=>x>at-MINUTE);
    times.push(at);
    recent.set(ip,times);
    if(times.length<=config.perMinute)return false;
    recent.delete(ip);
    paused.set(ip,at+config.pauseMinutes*MINUTE);
    return true;
  }
  function judge(tag,n){
    if(suspicious.get(today)?.has(tag.id)||n<config.least||first.get(tag.id)>before(today,config.baseDays))return;
    let base=0;
    for(let i=1;i<=config.baseDays;i++)base+=days.get(before(today,i))?.get(tag.id)||0;
    if(n<=base/config.baseDays*config.times)return;
    if(!suspicious.has(today))suspicious.set(today,new Set());
    suspicious.get(today).add(tag.id);
    log(`태그 집계 의심 · ${tag.name} · ${today} · ${n}회`);
  }
  // tag는 등록된 활성 태그 {id,name}, 아니면 null이다. 셌으면 true를 돌려준다.
  function count({tag,member,guest,ip}){
    const at=now();
    sweep(at);
    if(crowded(ip,at)||!tag)return false;
    const key=mark((member?"m:"+member:"g:"+guest)+":"+tag.id);
    if(seen.has(key))return false;
    if(!member){
      const address=mark("ip:"+ip);
      if((guests.get(address)||0)>=config.guestDaily)return false;
      add(guests,address);
    }
    seen.add(key);
    if(!days.has(today))days.set(today,new Map());
    if(!first.has(tag.id))first.set(tag.id,today);
    add(totals,tag.id);
    judge(tag,add(days.get(today),tag.id));
    changed("totals",{totals:[...totals],first:[...first]});
    changed(today,{counts:[...days.get(today)],suspicious:[...(suspicious.get(today)||[])]});
    return true;
  }
  // 가장 최근에 지난 새벽 4시.
  function due(at){
    const four=koreanMidnight(koreanDate(at))+config.hour*60*MINUTE;
    return at>=four?four:four-DAY;
  }
  // 계산할 04시의 전날까지 30일을 더한다. 늦게 계산해도 그 04시 뒤에 끝난 날은 넣지 않는다. ids는 기존 태그 순서이고 동률은 이 순서를 따른다.
  function rank(ids){
    const at=now(),slot=due(at),date=koreanDate(slot),sums=new Map();
    for(let i=1;i<=config.days;i++){
      const day=before(date,i);
      for(const [id,n] of days.get(day)||[])if(!suspicious.get(day)?.has(id))sums.set(id,(sums.get(id)||0)+n);
    }
    const place=new Map(ids.map((id,i)=>[id,i]));
    const rows=[...sums].filter(([id])=>place.has(id)).map(([id,sum])=>({id,sum})).sort((a,b)=>b.sum-a.sum||place.get(a.id)-place.get(b.id));
    ranking={slot,at:new Date(at).toISOString(),rows};
  }
  // 새벽 4시가 지났는데 아직 계산하지 않았으면 한 번 계산한다. 서버를 켤 때와 1분마다 부른다.
  function rankIfDue(ids){
    if(ranking.slot===due(now()))return false;
    rank(ids());
    return true;
  }
  const popular=()=>ranking.rows.filter(x=>x.sum>=config.minimum).map(x=>x.id);
  // 관리자 화면에만 준다.
  function report(){
    const date=koreanDate(now()),order=popular(),sums=new Map(ranking.rows.map(x=>[x.id,x.sum]));
    const flagged=id=>[...suspicious].filter(([day,ids])=>ids.has(id)&&day>=before(date,config.days)).map(([day])=>day).sort();
    const rows=[...totals].map(([id,total])=>({id,rank:order.indexOf(id)+1||null,recent:sums.get(id)||0,
      today:days.get(date)?.get(id)||0,total,suspicious:flagged(id)}));
    return {rankedAt:ranking.at,sample,rows:rows.sort((a,b)=>(a.rank||Infinity)-(b.rank||Infinity)||b.recent-a.recent||b.total-a.total||a.id-b.id)};
  }
  // 로컬 시연에서 화면을 확인하기 위한 가상의 지난 30일. 실제 이용 기록이 아니다.
  function fillSample(ids){
    sample=true;
    const date=koreanDate(now());
    ids.forEach((id,i)=>{
      const daily=(i*7)%23;
      if(!daily)return;
      for(let n=config.days;n>=1;n--){
        const day=before(date,n),odd=i===1&&n===1,times=odd?config.least+20:daily;
        if(!days.has(day))days.set(day,new Map());
        days.get(day).set(id,times);
        totals.set(id,(totals.get(id)||0)+times);
        if(!first.has(id))first.set(id,day);
        if(odd)suspicious.set(day,new Set([id]));
      }
    });
  }
  // 저장해 둔 합계를 되살린다. 확인값과 접속 주소는 저장하지 않으므로 다시 켠 날에는 같은 사람을 한 번 더 셀 수 있다.
  function load(name,x){
    const fill=(map,rows)=>rows.forEach(([id,v])=>map.set(id,v));
    if(name==="totals"){fill(totals,x.totals);fill(first,x.first);return;}
    days.set(name,new Map(x.counts));
    if(x.suspicious.length)suspicious.set(name,new Set(x.suspicious));
  }
  // 회귀 테스트가 남은 상태를 확인할 때만 쓴다.
  const state=()=>({totals,days,suspicious,seen,guests,recent,paused});
  return {count,sweep,rank,rankIfDue,popular,report,fillSample,load,state};
}
const counts=kept("tag_count",{restored:()=>{for(const [name,x] of counts)popularity.load(name,x);}});
export const popularity=createPopularity({changed:(name,x)=>{if(isLive())counts.set(name,x);}});
// 비회원 쿠키는 그날 안에서만 같은 사람인지 보려는 것이라 한국 시간 자정까지만 둔다.
export function guestCookie(at=Date.now()){
  const value=randomBytes(16).toString("hex"),left=Math.ceil((koreanMidnight(koreanDate(at))+DAY-at)/1000);
  return {value,header:`nadeuri_tag=${value}; Path=/api/tags; HttpOnly; SameSite=Strict; Max-Age=${left}`};
}
export const guestOf=req=>req.headers.cookie?.match(/(?:^|; *)nadeuri_tag=([0-9a-f]{32})(?:;|$)/)?.[1];
// 컴퓨터가 잠들었다 깨어나도 놓치지 않게 1분마다 본다.
export function startRanking(ids){
  popularity.sweep();
  popularity.rankIfDue(ids);
  setInterval(()=>{popularity.sweep();popularity.rankIfDue(ids);},MINUTE).unref();
}
