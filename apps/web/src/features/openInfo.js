import {heldOn} from "../shared/festival.js";
// 문장 전체가 약속한 형식일 때만 읽는다. 조금이라도 다르면 null(미확인)이다.
const clock="([01]\\d|2[0-3]):([0-5]\\d)";
const single=new RegExp("^"+clock+"$");
const range=new RegExp("^("+clock+") ?~ ?("+clock+"|24:00)$");
const names="일월화수목금토";
const weekday=/^([일월화수목금토])요일$/;
export const minutes=s=>s==="24:00"?1440:single.test(s||"")?60*Number(s.slice(0,2))+Number(s.slice(3)):null;
export const clockText=m=>[Math.floor(m/60)%24,m%60].map(x=>String(x).padStart(2,"0")).join(":");
export function parseOpen(value){
  const m=range.exec(String(value??"").trim());
  if(!m)return null;
  const from=minutes(m[1]),to=minutes(m[4]);
  return from<to?{from,to}:null;
}
// 쉬는 요일 번호 목록(일요일 0). 연중무휴는 빈 목록이다.
export function parseClosed(value){
  const text=String(value??"").trim();
  if(text==="연중무휴")return [];
  const days=text.replace(/^매주 /,"").split(/, ?/).map(x=>weekday.exec(x)?.[1]);
  return days.every(Boolean)?days.map(d=>names.indexOf(d)):null;
}
export function parseCheckin(value){
  const text=String(value??"").trim(),from=minutes(text.replace(/ ?이후$/,""));
  if(from!==null&&from<1440)return {from,to:null};
  return parseOpen(text);
}
export function openInfo(p,config){
  const closed=parseClosed(p?.info?.[config.info.closed]);
  return p?.group===config.groups.stay
    ?{stay:true,closed,hours:parseCheckin(p.info?.[config.info.checkin])}
    :{stay:false,closed,hours:parseOpen(p?.hours),event:p?.event};
}
// 축제 기간이 아닌 날. 날짜를 모르면 막지 않는다.
export const offSeason=(info,date)=>!!date&&!!info.event&&!heldOn(info.event,date);
// true 휴무, false 영업, null 미확인. 날짜를 모르면 쉬는 요일이 있는 곳은 미확인이다.
export function closedOn(info,date){
  if(offSeason(info,date))return true;
  if(!info.closed)return null;
  if(!info.closed.length)return false;
  const day=new Date((date||"")+"T00:00:00Z").getUTCDay();
  return Number.isNaN(day)?null:info.closed.includes(day);
}
export function infoNotes(info,date){
  const day=closedOn(info,date)===null;
  if(info.stay)return [
    !info.hours?"체크인 시간 확인 필요":info.hours.to===null?"체크인 마감 확인 필요":"",
    day?"휴무일 확인 필요":"",
  ].filter(Boolean);
  if(!info.hours)return [day?"영업시간·휴무일 확인 필요":"영업시간 확인 필요"];
  return day?["휴무일 확인 필요"]:[];
}
