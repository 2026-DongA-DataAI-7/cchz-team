import {estimatedLeg} from "../shared/geo.js";
import {hasPhoto} from "../shared/placePolicy.js";
import {minutes,openInfo,closedOn} from "./openInfo.js";
import {run,stay,dayLimit,breakfastStart,readyAt,broken} from "./timeline.js";
export const legKey=(a,b)=>a.id+"\n"+b.id;
// 식당을 넣지 못한 까닭. 가까이에 등록된 곳이 없을 때와, 있는데 시간이 맞지 않을 때를 나눈다.
const NO_MEAL="가까이에 등록된 식당이 없어요.",NO_MEAL_TIME="시간이 맞는 식당이 없어요.";
// 식사와 숙소를 넣지 못했을 때 남기는 말. 화면이 되돌려 보낸 안내가 우리가 한 말인지 볼 때 쓴다.
export const ROLE_REASONS=[NO_MEAL,NO_MEAL_TIME,"다른 일정과 겹쳐 뺐어요.","추천할 숙소를 찾지 못했어요.","종료 시각까지 도착할 숙소가 없어요."];
export const isMeal=role=>role==="breakfast"||role==="lunch"||role==="dinner";
// 0 식사로 쓰지 않음, 1 알 수 없음, 2 식사 가능
export function mealFit(p,meal){
  if((p.tags||[]).some(x=>meal.excludeTags.includes(x)))return 0;
  return !p.subcategory?1:meal.subcategories.includes(p.subcategory)?2:0;
}
export function experienceTags(p,config){
  return config.groups.experience.includes(p.group)&&!config.notExperience.includes(p.subcategory)?(p.tags||[]).filter(x=>!config.broadTags.includes(x)):[];
}
export function candidate(p,config,setting={},booking=null){
  return {p,id:p.id,info:openInfo(p,config),role:null,auto:false,setting,
    fixed:minutes(booking?.time)??minutes(setting.time),booked:!!booking,
    duration:Number(setting.minutes)>0?Number(setting.minutes):stay(p,booking,config)};
}
// 하루를 만든다. 식사와 숙소를 먼저 놓고 그 사이를 채운다.
// ctx는 여행 전체의 상태, day는 이날의 조건이다.
export function buildDay(ctx,day){
  const {config,mode,legs,score,placed,used,tags,stats}=ctx,{date,departure,from,overnight}=day;
  const limit=dayLimit(departure,day.halfDay,config),visitEnd=minutes(config.visitEnd);
  const leg=(a,b)=>legs.get(legKey(a,b))??estimatedLeg(a,b,mode)?.estimatedMinutes??null;
  const gap=(a,b)=>a&&b?leg(a,b)??config.unknownTravel:0;
  const list=[],notices=[];
  let times=[],limits=[];
  const at=i=>i<0?from:list[i]?.p;
  const find=role=>list.findIndex(n=>n.role===role);
  // 날짜가 끝나는 자리. 숙소가 고정된 예약이 아니면 항상 마지막이다.
  const tail=()=>list.length&&list[list.length-1].role==="stay"&&list[list.length-1].fixed==null?list.length-1:list.length;

  function latest(n,role){
    if(closedOn(n.info,date))return -Infinity;
    const {hours}=n.info;
    if(role==="stay")return Math.min(limit,hours?.to??Infinity);
    const end=n.info.stay?limit:Math.min(limit,hours?.to??Infinity);
    return Math.min(end-n.duration,isMeal(role)?minutes(config.meals[role].to):Infinity);
  }
  function refresh(){
    list.forEach((n,i)=>n.gap=gap(at(i-1),n.p));
    times=run(list,departure,config);
    limits=[];
    for(let i=list.length-1;i>=0;i--){
      const n=list[i];
      if(n.fixed!=null||(i===0&&n.role==="breakfast")){limits[i]=times[i].start;continue;}
      const next=i+1<list.length?limits[i+1]-gap(n.p,list[i+1].p)-n.duration:Infinity;
      // 이미 어긋난 사용자의 장소는 더 늦추지만 않는다.
      limits[i]=Math.max(Math.min(n.last,next),times[i].start);
    }
  }
  function add(i,n,role,last=latest(n,role)){
    list.splice(i,0,{...n,role,last});
    if(!placed.includes(n.id))placed.push(n.id);
    used.add(n.id);
    for(const tag of experienceTags(n.p,config))tags.add(tag);
    refresh();
  }
  // 후보 n을 i번째 자리에 넣을 수 있는지와 늘어나는 이동시간.
  function fit(n,role,i,last){
    stats.checked++;
    const a=at(i-1),next=list[i],here=n.probe?0:gap(a,n.p);
    // 출발하는 숙소가 없으면 전날 마지막 장소와의 거리만 비교에 쓴다.
    // 출발지도 전날 장소도 담아 둔 곳도 없는 첫 장소는 후보가 몰린 곳에서 고른다. 점수만 보면 그날의 중심이 외딴곳이 된다.
    const near=a||n.probe?a:day.near||(!list.length&&ctx.hub)||null;
    let start=(i?times[i-1].free:departure)+here;
    if(role==="breakfast")start=breakfastStart(departure,config);
    else if(role)start=Math.max(start,readyAt(role,n.info,list[0]?.role==="breakfast"?times[0].start:null,config));
    if(start>last||(n.info.hours&&start<n.info.hours.from))return null;
    let after=0;
    if(next){
      const raw=n.probe?gap(a,next.p):leg(n.p,next.p);
      // 확정 예약 앞에는 이동시간을 모르는 장소를 넣지 않는다.
      if(raw===null&&next.booked)return null;
      after=raw??config.unknownTravel;
      const free=role==="breakfast"?Math.max(start+n.duration,departure):start+n.duration;
      if(free+after>limits[i])return null;
    }
    return {n,i,last,start,detour:(near===a?here:gap(near,n.p))+after-(next&&near?gap(near,next.p):0)};
  }
  // 앞에서부터 중요한 기준이다. 작을수록 먼저 고른다.
  function rank(n,role){
    const {info}=n,closed=closedOn(info,date)===null;
    const unknown=info.stay?2*(!info.hours?2:info.hours.to===null?1:0)+closed:Number(!info.hours||closed);
    const same=!role&&list.some(x=>!isMeal(x.role)&&x.role!=="stay"&&x.p.group===n.p.group);
    return [isMeal(role)?2-mealFit(n.p,config.meals[role]):0,unknown,Number(leg(n.p,n.p)===null),Number(same)]
      .reduce((sum,x)=>sum*10+x,0);
  }
  // 추천이 고르는 곳이 돌아가도 되는 한도. 추천 코스(tidy)는 식사와 숙소도 가까운 곳만 고른다.
  const reach=role=>!ctx.tidy?config.maxDetour:Math.min(config.maxDetour,role?config.maxRoleDetour:config.maxVisitDetour);
  function pick(pool,role,lo,hi,mine=false){
    let rows=[],low=Infinity;
    const early=!role&&!mine?visitEnd-1:Infinity,dinner=find("dinner");
    for(const n of pool){
      if(!mine&&(used.has(n.id)||(!role&&experienceTags(n.p,config).some(x=>tags.has(x)))))continue;
      if(isMeal(role)&&!mealFit(n.p,config.meals[role]))continue;
      const last=latest(n,role);
      let best=null;
      for(let i=lo;i<=hi;i++){
        const row=fit(n,role,i,dinner>=i?last:Math.min(last,early));
        if(row&&(mine||row.detour<=reach(role))&&(!best||row.detour<best.detour||((mine||role)&&row.detour===best.detour)))best=row;
      }
      if(!best)continue;
      const r=rank(n,role);
      if(r>low)continue;
      if(r<low){low=r;rows=[];}
      rows.push(best);
    }
    if(!rows.length)return null;
    // 가장 덜 돌아가는 곳과 비슷한 후보끼리 관심도를 본다. 찜은 돌아가는 한도 안이면 그 폭 밖이어도 본다.
    const near=rows.reduce((m,x)=>Math.min(m,x.detour),Infinity)+config.detourTolerance;
    const fav=x=>!mine&&ctx.favs.has(x.n.id);
    // 관심사에 잘 맞는 방문지는 조금 더 돌아가도 본다. 취향이 없으면 점수가 낮아 해당하지 않는다.
    const keen=x=>ctx.tidy&&!role&&!mine&&x.detour<=near-config.detourTolerance+config.interestTolerance&&(x.score=score(x.n.p,placed))>=config.interestMin;
    rows=rows.filter(x=>x.detour<=near||fav(x)||keen(x));
    if(rows.length>1)for(const x of rows)x.score=score(x.n.p,placed)+(fav(x)?config.favBonus:0);
    return rows.reduce((a,b)=>b.score>a.score||(b.score===a.score&&
      (b.detour<a.detour||(b.detour===a.detour&&String(b.n.id)<String(a.n.id))))?b:a);
  }
  // 추천 코스(tidy)의 숙소와 식당 후보에는 사진 없는 곳도 있다. 가까운 곳에 사진 있는 곳이 없을 때만 고른다.
  // 고른 지역에 맞는 식당이 없으면 지역 밖의 가까운 식당을 본다. 돌아가는 한도는 같다.
  const pickRole=(pool,role,lo,hi)=>(ctx.tidy&&pick(pool.filter(n=>hasPhoto(n.p)),role,lo,hi))||pick(pool,role,lo,hi)
    ||(isMeal(role)&&ctx.around?.length?pick(ctx.around.filter(n=>hasPhoto(n.p)),role,lo,hi)||pick(ctx.around,role,lo,hi):null);
  function place(pool,role,mine){
    const lunch=find("lunch"),dinner=find("dinner"),first=list[0]?.role==="breakfast"?1:0;
    const lo=role==="breakfast"?0:role==="dinner"?Math.max(lunch+1,first):role==="stay"?list.length:first;
    const hi=role==="breakfast"?0:role==="stay"?list.length:dinner>=0&&role!=="dinner"?dinner:tail();
    // 기준 장소로 하루를 시작하고, 사용자가 담은 곳은 저녁 전에 들르게 한다. 시간이 안 맞을 때만 순서를 바꾼다.
    let after=lo;
    if(role==="lunch"||role==="dinner")list.forEach((n,i)=>{
      if(i<hi&&n.fixed==null&&!n.role&&(n.anchor||role==="dinner"))after=Math.max(after,i+1);
    });
    const row=mine?pick(pool,role,after,hi,mine)||(after>lo?pick(pool,role,lo,hi,mine):null)
      :role==="stay"?pickRole(pool,role,lo,hi):pickRole(pool,role,after,hi)||(after>lo?pickRole(pool,role,lo,hi):null);
    if(row)add(row.i,row.n,role,row.last);
    return row;
  }
  const roomFor=role=>{
    const probe={probe:true,p:null,info:{},duration:config.duration[config.groups.meal]??config.defaultDuration};
    const last=Math.min(limit-probe.duration,minutes(config.meals[role].to));
    const lo=role==="breakfast"?0:role==="dinner"?Math.max(find("lunch")+1,0):list[0]?.role==="breakfast"?1:0;
    const hi=role==="breakfast"?0:role==="lunch"&&find("dinner")>=0?find("dinner"):tail();
    for(let i=lo;i<=hi;i++)if(fit(probe,role,i,last))return true;
    return false;
  };

  // 1. 예약과 사용자가 정한 시각
  const mine=day.keep.slice(),free=mine.filter(n=>n.fixed==null);
  const fixed=mine.filter(n=>n.fixed!=null).sort((a,b)=>a.fixed-b.fixed);
  const night=overnight&&!fixed.some(n=>n.info.stay)&&(free.find(n=>n.info.stay)||null);
  for(const n of fixed){
    const role=n.info.stay&&overnight?"stay":n.p.group===config.groups.meal?Object.keys(config.meals).find(k=>
      (k!=="breakfast"||day.morning)&&find(k)<0&&mealFit(n.p,config.meals[k])&&
      n.fixed>=minutes(config.meals[k].from)&&n.fixed<=minutes(config.meals[k].to)):null;
    add(list.length,n,role||null);
  }
  if(night)add(list.length,night,"stay");
  // 2. 사용자가 담은 장소
  let pending=[];
  // 규칙에 맞는 자리가 없는 곳도 빼지 않는다. 어긋남이 가장 적은 자리에 먼저 두고, 추천은 그 나머지 시간에 맞춘다.
  function force(n){
    let best=null;
    for(let i=0;i<=tail();i++){
      const trial=[...list.slice(0,i),{...n,role:null},...list.slice(i)].map((x,j,all)=>({...x,gap:gap(j?all[j-1].p:from,x.p)}));
      const cost=run(trial,departure,config).reduce((sum,x,j)=>
        sum+broken({...trial[j],...x},{date,limit,config}).length+Number(x.start<x.arrival),0);
      if(!best||cost<=best.cost)best={i,cost};
    }
    add(best.i,n,null);
  }
  for(const n of free.filter(n=>n!==night)){
    if(day.forced.has(n.id)){force(n);continue;}
    const food=n.p.group===config.groups.meal;
    const roles=food?["lunch","dinner",...(day.morning?["breakfast"]:[])].filter(k=>find(k)<0):[null];
    if(!roles.some(role=>(role!=="breakfast"||breakfastProblem()===null)&&place([n],role,true)))pending.push(n);
  }
  // 3. 식사와 숙소
  const repeat=overnight&&find("stay")<0&&day.stay;
  if(repeat){
    const n={...day.stay,auto:true,repeat:true,fixed:null,booked:false,setting:{}},row=fit(n,"stay",list.length,latest(n,"stay"));
    if(row)add(list.length,n,"stay",row.last);
  }
  function breakfastProblem(){
    const start=breakfastStart(departure,config),{maxWait}=config.meals.breakfast;
    const end=start+(config.duration[config.groups.meal]??config.defaultDuration);
    return end>departure?"출발 전에 식사를 마칠 수 없어 뺐어요.":departure-end>maxWait?"식사 뒤 출발까지 오래 비어 뺐어요.":null;
  }
  // 저녁이 늦어 숙소에 못 닿는 일이 없도록 숙소를 저녁보다 먼저 놓는다.
  const placeStay=()=>{
    if(overnight&&find("stay")<0&&!place(ctx.stays,"stay"))
      notices.push({role:"stay",reason:departure>limit?"종료 시각까지 도착할 숙소가 없어요.":"추천할 숙소를 찾지 못했어요."});
  };
  for(const role of ["breakfast","lunch","dinner"]){
    if(role==="dinner")placeStay();
    if(find(role)>=0||(role==="breakfast"&&!day.morning))continue;
    const reason=role==="breakfast"?breakfastProblem():null;
    if(reason){notices.push({role,reason});continue;}
    if(place(ctx.meals,role))continue;
    const {from:open,to}=config.meals[role],length=config.duration[config.groups.meal]??config.defaultDuration;
    const basic=role==="breakfast"||(departure<=minutes(to)&&Math.max(departure,minutes(open))+length<=limit);
    if(basic)notices.push({role,reason:roomFor(role)?NO_MEAL:"다른 일정과 겹쳐 뺐어요."});
  }
  // 4. 빈 시간을 앞에서부터 채운다.
  const full=new Set();
  // 추천 코스(tidy)는 식사와 숙소를 뺀 방문지를 하루 maxVisitsPerDay곳까지만 둔다. 사용자가 담은 곳은 그 수에 들지만 빼지 않는다.
  const visits=()=>list.filter(n=>!n.role).length;
  for(let count=0;count<config.maxAddsPerDay&&(!ctx.tidy||pending.length||visits()<config.maxVisitsPerDay);){
    const dinner=find("dinner"),end=dinner>=0?dinner:tail();
    let done=true;
    for(let i=list[0]?.role==="breakfast"?1:0;i<=end;i++){
      const next=list[i],key=next?.id??"";
      if(full.has(key))continue;
      const open=!next||(dinner<0&&i===end)||times[i].wait>=config.minFree;
      if(!open)continue;
      const own=pick(pending,null,i,i,true),row=own||(ctx.tidy&&visits()>=config.maxVisitsPerDay?null:pick(ctx.visits,null,i,i));
      if(!row){full.add(key);continue;}
      if(own)pending=pending.filter(n=>n!==own.n);
      add(row.i,row.n,null,row.last);
      count++;done=false;
      break;
    }
    if(done)break;
  }
  // 5. 되돌아가는 길을 줄인다. 추천이 넣은 곳만 옮기고, 시각 조건이 그대로 지켜지고 빈 시간이 늘지 않을 때만 받아들인다.
  function tidy(){
    const movable=n=>n.auto&&!n.role&&n.fixed==null&&!n.repeat;
    const travel=()=>list.reduce((sum,n,i)=>sum+gap(at(i-1),n.p),0);
    const waiting=()=>times.reduce((sum,x)=>sum+x.wait,0);
    const sound=()=>list.every((n,i)=>n.fixed!=null?times[i].arrival<=n.fixed:
      times[i].start<=n.last&&(!n.info.hours||times[i].start>=n.info.hours.from));
    for(let round=0;round<config.maxTidy;round++){
      const before=travel(),idle=waiting(),dinner=find("dinner");
      const lo=list[0]?.role==="breakfast"?1:0,hi=(dinner>=0?dinner:tail())-1;
      let moved=false;
      for(let i=lo;i<=hi&&!moved;i++){
        if(!movable(list[i]))continue;
        for(let j=lo;j<=hi&&!moved;j++){
          if(j===i)continue;
          const [n]=list.splice(i,1);
          list.splice(j,0,n);
          refresh();
          if(travel()<before&&sound()&&waiting()<=idle){moved=true;break;}
          list.splice(j,1);
          list.splice(i,0,n);
        }
      }
      if(!moved){refresh();break;}
    }
  }
  // 6. 식사와 숙소는 방문지가 정해지기 전에 골랐다. 다 놓인 자리에서 가까운 곳으로 다시 고르고, 가까운 곳이 없으면 비워 둔다.
  function resettle(){
    const drop=i=>{
      const [n]=list.splice(i,1);
      used.delete(n.id);
      if(placed.includes(n.id))placed.splice(placed.indexOf(n.id),1);
      refresh();
      return n;
    };
    const chosen=n=>n.role&&n.auto&&n.fixed==null&&!n.repeat&&!n.booked;
    for(const role of [...Object.keys(config.meals),"stay"]){
      const i=find(role),missed=notices.findIndex(x=>x.role===role);
      // 처음에 못 넣은 식사와 숙소는 방문지가 놓인 지금 한 번 더 찾는다.
      if(i<0&&missed>=0&&role!=="breakfast"&&place(role==="stay"?ctx.stays:ctx.meals,role))notices.splice(missed,1);
      if(i<0||!chosen(list[i]))continue;
      drop(i);
      const stay=role==="stay";
      const row=pickRole(stay?ctx.stays:ctx.meals,role,i,i);
      if(row){add(row.i,row.n,role,row.last);continue;}
      notices.push({role,reason:stay?"추천할 숙소를 찾지 못했어요.":NO_MEAL});
    }
  }
  if(ctx.tidy){tidy();if(config.resettle)resettle();}
  if(!list.some(n=>n.role!=="stay")&&!notices.some(x=>x.role!=="stay"&&x.role!=="breakfast"))
    notices.push({role:"day",reason:departure>=visitEnd?"출발 시간이 늦어 넣을 장소가 없어요.":"조건에 맞는 장소를 찾지 못했어요."});

  // 식당을 넣지 못한 까닭을 일정이 다 놓인 뒤에 정한다. 돌아가는 한도 안에 맞는 식당이 등록되어 있는데
  // 영업시간, 휴무, 앞뒤 일정 때문에 넣지 못했으면 "시간이 맞는 식당이 없어요."라고 한다.
  // 시간을 빼고 거리만 본다. 일정의 어느 자리에 끼워도 돌아가는 한도 안이면 가까이에 있는 식당이다. 이미 넣은 식당은 세지 않는다.
  const spots=list.map(n=>n.p),far=(a,b)=>leg(a,b)??Infinity;
  const close=(m,limit)=>spots.some((next,i)=>{const prev=spots[i-1];return (prev?far(prev,m):0)+far(m,next)-(prev?far(prev,next):0)<=limit;})||
    (spots.length>0&&far(spots[spots.length-1],m)<=limit);
  const listed=role=>[...ctx.meals,...(ctx.around||[])].some(m=>!used.has(m.id)&&mealFit(m.p,config.meals[role])&&close(m.p,reach(role)));
  for(const x of notices)if(x.reason===NO_MEAL&&listed(x.role))x.reason=NO_MEAL_TIME;

  const order=["day",...Object.keys(config.meals),"stay"];
  notices.sort((a,b)=>order.indexOf(a.role)-order.indexOf(b.role));

  // 실제 이동시간을 반영했을 때 추천 조건이 그대로 지켜지는지 본다.
  function valid(){
    refresh();
    return list.every((n,i)=>{
      const x=times[i];
      if(n.fixed!=null)return x.arrival<=n.fixed;
      const detour=n.gap+(i+1<list.length?gap(n.p,list[i+1].p)-gap(at(i-1),list[i+1].p)*Number(!!at(i-1)):0);
      return x.start<=n.last&&(!n.auto||((!n.info.hours||x.start>=n.info.hours.from)&&(detour<=config.maxDetour||n.repeat)));
    });
  }
  return {list,notices,valid,pending};
}
