import {minutes} from "./openInfo.js";
// 기간별 일차 수. 하루 장소 수는 course.js가 시간에 맞춰 정한다.
export const durations={반나절:1,당일치기:1,"1박 2일":2,연박:3};
export const MAX_NIGHTS=30;
const record=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
export function nightsOf(p){
  const raw=Number(p?.nights??(/^([0-9]+)박/.exec(p?.length||"")?.[1])??(Array.isArray(p?.days)?p.days.length-1:2));
  return Math.max(2,Math.min(MAX_NIGHTS,Number.isFinite(raw)?Math.floor(raw):2));
}
// 일차 번호 목록.
export function counts(length,nights=2){
  const long=length==="연박"||(/^\d+박 \d+일$/.test(length)&&length!=="1박 2일");
  return Array.from({length:long?nightsOf({nights,length})+1:durations[length]||1},(_,i)=>i);
}
// 날짜별 배열이 저장 형식이다. 장소 ID만 키로 쓰던 예전 형식은 읽기만 한다.
export function daySettings(p,i){
  const all=p.stopSettings;
  if(Array.isArray(all))return record(all[i])?all[i]:{};
  if(!record(all))return {};
  return Object.fromEntries((p.days?.[i]||[]).filter(id=>record(all[id])).map(id=>[id,{...all[id]}]));
}
export function normalizePlan(p){
  const length=Object.hasOwn(durations,p.length)?p.length:/^\d+박 \d+일$/.test(p.length||"")?"연박":"반나절";
  const nights=nightsOf(p),source=Array.isArray(p.days)?p.days.map(d=>Array.isArray(d)?d:[]):[];
  const n=counts(length,nights).length;
  const settings=Array.from({length:Math.max(n,source.length)},(_,i)=>daySettings(p,i));
  const days=Array.from({length:n},(_,i)=>(source[i]||[]).slice());
  // 줄어든 일차의 장소와 정한 시각은 마지막 일차로 옮긴다.
  for(const [i,ids] of source.slice(n).entries())for(const id of ids){
    if(days[n-1].includes(id))continue;
    days[n-1].push(id);
    if(settings[n+i][id])settings[n-1]={...settings[n-1],[id]:settings[n+i][id]};
  }
  return {...p,departure:/^([01]\d|2[0-3]):[0-5]\d$/.test(p.departure)?p.departure:"09:00",length,nights,days,
    day:Math.min(n-1,Math.max(0,Number.isInteger(p.day)?p.day:0)),stopSettings:settings.slice(0,n),
    notices:days.map((_,i)=>Array.isArray(p.notices?.[i])?p.notices[i]:[]),
    // 내 주변으로 고른 반경(km). 옛 일정에 값이 없으면 10km다.
    around:Number.isFinite(p.around)&&p.around>0&&p.around<=50?p.around:10,
    mode:["car","walk","publictraffic","bicycle"].includes(p.mode)?p.mode:"car"};
}
export const titleOf=p=>p.length==="연박"?`${p.nights}박 ${p.nights+1}일`:p.length;
export function storedPlan(p){
  const {region,start,departure,length,party,days,day,nights,stopSettings,notices,mode,around}=normalizePlan(p);
  return {region,start,departure,length,party,days,day,nights,stopSettings,notices,mode,around};
}
// 그날 묵는 곳. 직접 체크한 곳이 먼저이고, 없으면 체크를 풀지 않은 마지막 숙소다. 하루에 한 곳이다.
export function sleepAt(ids,settings,lodging){
  const picked=ids.filter(id=>settings[id]?.sleep===true).pop();
  return picked||ids.filter(id=>settings[id]?.sleep!==false&&(lodging(id)||settings[id]?.role==="stay")).pop()||null;
}
// 시각을 바꾼 장소를 시간순에 맞는 자리로 옮긴 순서. times는 바꾸기 전에 화면에 보이던 시각이다.
// 그날 묵는 숙소는 늘 맨 뒤에 있으므로 움직이지 않고, 다른 장소도 그 뒤로 가지 않는다.
// 다른 곳끼리 이미 어긋나 있으면 시간순이 가장 덜 어긋나는 자리, 그중 지금 자리와 가장 가까운 곳에 둔다.
export function placeByTime(ids,times,id,at){
  const from=ids.indexOf(id);
  if(times[from].role==="stay")return ids;
  const others=ids.map((x,i)=>({id:x,stay:times[i].role==="stay",start:minutes(times[i].time)+times[i].offset*1440})).filter(x=>x.id!==id);
  const stay=others.findIndex(x=>x.stay),end=stay<0?others.length:stay;
  const wrong=k=>others.slice(0,end).filter((x,i)=>i<k?x.start>at:x.start<at).length;
  let best=Math.min(from,end);
  for(let k=0;k<=end;k++){
    const gap=wrong(k)-wrong(best);
    if(gap<0||(gap===0&&Math.abs(k-from)<Math.abs(best-from)))best=k;
  }
  const rest=others.map(x=>x.id);
  rest.splice(best,0,id);
  return rest;
}
