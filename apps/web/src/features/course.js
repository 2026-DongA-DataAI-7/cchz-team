import {eligible,routeSignature,estimatedLeg} from '../shared/geo.js';
import {resolveLegs} from "./routeLegs.js";
import {courseConfig} from "./courseConfig.js";
import {minutes} from "./openInfo.js";
import {placeScorer} from "./placeScore.js";
import {buildDay,candidate,experienceTags,legKey,mealFit} from "./courseDay.js";
import {hub} from "./courseHub.js";
import {addDays} from "../shared/koreanDate.js";
// keep: 날짜별 [{id,setting}]. 사용자가 담은 장소라 빼지 않는다.
// tidy: 일정 화면과 여행 도우미의 추천 코스에서 켠다. 하루를 한 동네에 모으고, 방문지 수를 제한하고, 다 고른 뒤 되돌아가는 길을 줄인다.
// favs: 찜한 곳의 id. tidy에서만 쓴다. 돌아가는 한도 안이면 먼저 고르고, 안 맞으면 넣지 않는다.
// around: 고른 지역 밖의 식당. tidy에서만 쓴다. 지역 안에 맞는 식당이 없을 때만, 같은 한도 안에서 고른다.
function trip({items,pool=items,days,start,departure="09:00",halfDay=false,mode="car",keep=[],anchor,records=[],origin=null,
  vectors,taste,score,tidy=false,favs=[],around=[],config=courseConfig}){
  const usable=[...new Map(pool.filter(eligible).map(p=>[p.id,p])).values()].map(p=>({...candidate(p,config),auto:true}));
  // 이미 담은 곳은 휴업이나 폐업이어도 남긴다. 새 후보만 거른다.
  const by=new Map(items.map(p=>[p.id,p]));
  const group=names=>usable.filter(n=>names.includes(n.p.group));
  const inside=new Set(usable.map(n=>n.id));
  const outside=tidy?[...new Map(around.filter(p=>eligible(p)&&p.group===config.groups.meal&&!inside.has(p.id)).map(p=>[p.id,p])).values()].map(p=>({...candidate(p,config),auto:true})):[];
  const dates=Array.from({length:days},(_,i)=>addDays(start,i));
  const confirmed=dates.map(date=>date?records.filter(r=>r.status==="confirmed"&&r.date===date&&by.has(r.placeId)):[]);
  const mine=dates.map((_,i)=>{
    // 다른 날에 예약한 곳이라도 사용자가 이날 담았으면 그대로 둔다.
    const rows=(keep[i]||[]).filter(x=>by.has(x.id));
    for(const r of confirmed[i])if(!rows.some(x=>x.id===r.placeId))rows.push({id:r.placeId});
    return rows;
  });
  if(by.has(anchor)&&!mine.flat().some(x=>x.id===anchor))mine[0].unshift({id:anchor});
  // 이미 담은 장소를 기준으로 골라도 그날의 시작으로 삼는다.
  for(const rows of mine)rows.sort((a,b)=>Number(b.id===anchor)-Number(a.id===anchor));
  const kept=mine.map((rows,i)=>rows.map(x=>({
    ...candidate(by.get(x.id),config,x.setting,confirmed[i].find(r=>r.placeId===x.id)),anchor:x.id===anchor})));
  const all=kept.flat();
  const ctx={config,mode,legs:new Map(),stats:{checked:0,requests:0},tidy,favs:new Set(tidy?favs:[]),hub:null,
    meals:group([config.groups.meal]),around:outside,stays:group([config.groups.stay]),visits:group(config.groups.visit),
    score:score||placeScorer(items,{vectors,taste,config}),
    placed:[],used:new Set(all.map(n=>n.id)),tags:new Set(all.flatMap(n=>experienceTags(n.p,config)))};
  // 묵는 여행은 숙소가 가까운 곳에서 첫날을 시작한다.
  if(tidy)ctx.hub=hub(ctx.visits.map(n=>n.p),config,days>1?{stays:ctx.stays.map(n=>n.p),meals:ctx.meals.map(n=>n.p).filter(p=>mealFit(p,config.meals.lunch)),
    close:(a,b)=>(estimatedLeg(a,b,mode)?.estimatedMinutes??Infinity)<=config.maxRoleDetour}:{});
  const base=days>1?all.find(n=>n.info.stay):null;
  let last=null,near=null;
  const result={days:[],settings:[],notices:[],routes:[],stats:ctx.stats};
  // 다시 맞출 수 있게 상태를 복사해 하루를 만든다. commit해야 확정된다.
  function build(i){
    const from=i?last?.p||null:origin&&{...origin,id:"origin"},forced=new Set();
    let local,day;
    do{
      local={...ctx,placed:ctx.placed.slice(),used:new Set(ctx.used),tags:new Set(ctx.tags)};
      day=buildDay(local,{date:dates[i],departure:minutes(departure)??540,halfDay,from,near,keep:kept[i],forced,
        overnight:i<days-1,morning:i>0,stay:last||base});
      for(const n of day.pending)forced.add(n.id);
    }while(day.pending.length);
    return {...day,from,commit(){
      Object.assign(ctx,{placed:local.placed,used:local.used,tags:local.tags});
      last=day.list.filter(n=>n.role==="stay").pop()||null;
      near=day.list[day.list.length-1]?.p||near;
      result.days.push(day.list.map(n=>n.id));
      result.settings.push(Object.fromEntries(day.list.map(n=>{
        const {role,auto,...setting}=n.setting;
        return [n.id,{...setting,...(n.role?{role:n.role}:{}),...(n.auto?{auto:true}:{})}];
      })));
      result.notices.push(day.notices);
    }};
  }
  return {ctx,result,build,mode,config};
}
// 추정 이동시간만으로 만드는 추천 코스.
export function course(options){
  const {result,build}=trip(options);
  for(let i=0;i<options.days;i++)build(i).commit();
  return result;
}
// 확정한 순서만 실제 경로를 조회하고, 조건이 깨지면 정해진 횟수 안에서 다시 맞춘다.
// lookup은 경로를 구하는 방법이다. 화면은 최근 경로를 다시 쓰는 방법을 넘긴다.
export async function courseWithRoutes(options,request,isCurrent=()=>true,lookup=resolveLegs){
  const {ctx,result,build,mode,config}=trip(options);
  const counted=body=>{ctx.stats.requests++;return request(body);};
  for(let i=0;i<options.days&&isCurrent();i++){
    let order=null,day;
    for(let n=0;;n++){
      day=build(i);
      const ids=day.list.map(x=>x.id).join("\n");
      if(ids===order)break;
      order=ids;
      const points=[...(day.from?[{...day.from,id:"origin"}]:[]),...day.list.map(x=>x.p)];
      const route=await lookup(points,mode,counted,isCurrent);
      result.routes[i]={sig:routeSignature(points,mode),route};
      const stops=[...(day.from?[day.from]:[]),...day.list.map(x=>x.p)];
      route?.legs.forEach((leg,j)=>{
        if(leg&&!leg.fallback)ctx.legs.set(legKey(stops[j],stops[j+1]),Math.ceil(leg.seconds/60));
      });
      if(day.valid()||n>=config.maxRequeries)break;
    }
    day.commit();
  }
  return result;
}
