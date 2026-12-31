// 도우미 초안의 장소마다 도착 시각을 구한다. 일정 화면과 같은 계산(timeline)을 쓰고, 길은 조회하지 않아 직선 거리로 어림한다.
import {timeline} from "./timeline.js";
import {sleepAt} from "./planModel.js";
import {courseConfig} from "./courseConfig.js";
import {point} from "../shared/geo.js";

export const DEPARTURE="09:00";
// 고를 수 있는 출발 시간. 30분 간격이다.
export const DEPARTURES=Array.from({length:13},(_,i)=>String(6+Math.floor(i/2)).padStart(2,"0")+":"+(i%2?"30":"00"));
export const validDeparture=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
// 일정 화면이 식사 시간대를 벗어났을 때 붙이는 경고. 같은 판정을 쓴다.
const OFF_MEAL="식사 시간대가 아니에요";
// 초안의 번호(order)마다 시각을 돌려준다. 장소를 모르는 날은 비운다.
export const draftTimes=(plan,items,departure=DEPARTURE)=>draftClock(plan,items,departure).times;
// times: 번호마다 시각. offMeal: 점심이나 저녁이 식사 시간대를 벗어났는지. 출발 시간을 바꿔도 장소와 순서는 그대로라 생길 수 있다.
export function draftClock(plan,items,departure=DEPARTURE){
  const by=new Map((items||[]).map(p=>[p.id,p])),days=plan?.days||[],settings=plan?.settings||[],out=new Map();
  let offMeal=false;
  let order=0;
  days.forEach((ids,d)=>{
    const first=order+1;
    order+=ids.length;
    if(!ids.length||ids.some(id=>!by.has(id)))return;
    // 전날 묵은 곳에서 나선다. 일정 화면과 같다.
    const slept=d>0?by.get(sleepAt(days[d-1],settings[d-1]||{},id=>by.get(id)?.group===courseConfig.groups.stay)):null;
    const points=[...(point(slept)?[{...slept,id:"origin"}]:[]),...ids.map(id=>({...by.get(id),id}))];
    const rows=timeline(points,{departure:validDeparture(departure)?departure:DEPARTURE,mode:"car",stopSettings:settings[d]||{},
      overnight:d<days.length-1,halfDay:plan.length==="반나절"});
    rows.forEach((row,i)=>out.set(first+i,row.time));
    offMeal=offMeal||rows.some(row=>row.warnings.includes(OFF_MEAL));
  });
  return {times:out,offMeal};
}
