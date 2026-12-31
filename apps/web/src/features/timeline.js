import {estimatedLeg} from "../shared/geo.js";
import {courseConfig} from "./courseConfig.js";
import {minutes,clockText,openInfo,closedOn,offSeason,infoNotes} from "./openInfo.js";
export function stay(p,booking,config=courseConfig){
  const duration=Number(booking?.duration?.max||p?.experienceMinutes||p?.products?.find(x=>x.type==="체험"&&x.duration)?.duration);
  return duration>0?duration+config.experienceBuffer:(config.duration[p?.subcategory]||config.duration[p?.group]||config.defaultDuration);
}
// 하루가 끝나야 하는 시각.
export function dayLimit(departure,halfDay,config=courseConfig){
  return halfDay?Math.min(departure+config.halfDayMinutes,minutes(config.dayEnd)):minutes(config.dayEnd);
}
export function breakfastStart(departure,config=courseConfig){
  const {from,to,beforeDeparture}=config.meals.breakfast;
  return Math.min(minutes(to),Math.max(minutes(from),departure-beforeDeparture));
}
// 자동으로 정하는 시각이 기다려야 하는 가장 이른 시각.
export function readyAt(role,info,breakfast,config){
  if(role==="stay")return info.hours?.from??0;
  if(role!=="lunch"&&role!=="dinner")return 0;
  return Math.max(minutes(config.meals[role].from),info.hours?.from??0,
    role==="lunch"&&breakfast!=null?breakfast+config.mealGap:0);
}
// 추천과 화면이 같은 시각을 쓰도록 순서대로 한 번만 계산한다.
export function run(nodes,departure,config){
  let free=departure,breakfast=null;
  return nodes.map((n,i)=>{
    let arrival=free+n.gap,start;
    if(i===0&&n.role==="breakfast"){
      start=n.fixed??breakfastStart(departure,config);
      arrival=start;
    }else start=n.fixed??Math.max(arrival,readyAt(n.role,n.info,breakfast,config));
    if(n.role==="breakfast")breakfast=start;
    const end=start+n.duration,previous=free;
    free=n.role==="breakfast"?Math.max(end,departure):end;
    return {start,end,arrival,wait:Math.max(0,start-arrival),rest:free-end,free,overlap:start<previous};
  });
}
export function timeline(points,{departure,mode,stopSettings={},records=[],date,route,overnight=false,sleep,halfDay=false,config=courseConfig}){
  const begin=minutes(departure)??540,limit=dayLimit(begin,halfDay,config);
  const nodes=[],result=[];
  for(const [i,p] of points.entries()){
    if(p.id==="origin")continue;
    const booking=records.find(r=>r.status==="confirmed"&&r.placeId===p.id&&r.date===date);
    const setting=stopSettings[p.id]||{},leg=route?.legs?.[i-1];
    const fallback=i>0&&leg?.meters==null?estimatedLeg(points[i-1],p,mode):null;
    const meters=i===0?0:leg?.meters??fallback?.meters??null;
    const from=points[i-1]?.id;
    const manual=setting.from===from&&setting.travelMode===mode&&Number.isInteger(setting.travel)&&setting.travel>0&&setting.travel<=1440?setting.travel:null;
    const travel=Number.isFinite(leg?.seconds)?Math.ceil(leg.seconds/60):
      i===0?0:fallback?.estimatedMinutes??manual;
    const reserved=travel==null&&!!(setting.auto||stopSettings[from]?.auto);
    // sleep을 받으면 그곳만 숙박이다. 받지 않으면 묵는 날의 숙소를 모두 숙박으로 본다.
    const role=sleep===undefined?setting.role||(overnight&&p.group===config.groups.stay?"stay":null):
      p.id===sleep?"stay":setting.role==="stay"?null:setting.role||null;
    const duration=Number(setting.minutes)>0?Number(setting.minutes):stay(p,booking,config);
    nodes.push({role,duration,gap:travel??(reserved?config.unknownTravel:0),info:openInfo(p,config),
      fixed:minutes(booking?.time)??minutes(setting.time)});
    result.push({from,duration,travel,meters,role,reserved,
      estimated:!leg||(leg.fallback??!!route?.fallback)});
  }
  const times=run(nodes,begin,config);
  return result.map((row,i)=>{
    const at=times[i],last=i===nodes.length-1;
    return {...row,time:clockText(at.start),offset:Math.floor(at.start/1440),
      conflict:at.start<at.arrival,overlap:at.overlap,
      wait:at.wait>=config.minFree?at.wait:0,
      rest:!last&&at.rest>=config.minFree?at.rest:0,
      notes:infoNotes(nodes[i].info,date),
      warnings:broken({...nodes[i],...at},{date,limit,config})};
  });
}
// 완성된 일정에서 어긋난 규칙. 고치지 않고 알리기만 한다.
export function broken({role,info,start,end},{date,limit,config}){
  const {hours}=info,meal=config.meals[role],list=[];
  if(offSeason(info,date))list.push("축제 기간이 아니에요");
  else if(closedOn(info,date))list.push("휴무일이에요");
  if(info.stay){
    if(hours&&(start<hours.from||(hours.to!==null&&start>hours.to)))list.push("체크인 시간이 아니에요");
  }else if(hours&&(start<hours.from||end>hours.to))list.push("영업시간이 아니에요");
  if(meal&&(start<minutes(meal.from)||start>minutes(meal.to)))list.push("식사 시간대가 아니에요");
  if((role==="stay"?start:end)>limit)list.push("하루 종료 시각을 넘어요");
  return list;
}
