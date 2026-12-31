import {todayInKorea} from "./koreanDate.js";
export {todayInKorea};
// 축제·공연의 기간과 상태. 상태는 저장하지 않고 한국 날짜로 그때그때 계산한다. 화면과 서버가 함께 쓴다.
// event = {kind, periods:[{startsOn, endsOn, yearly, always, closedOn, noticeDays}]}. 기간이 없으면 일정 미정이다.
export const FESTIVAL="축제/공연";
export const festivalKinds=["축제","공연","이벤트"];
export const STATE_LABEL={on:"진행 중",always:"상시 운영",preparing:"준비 중",upcoming:"예정",undated:"일정 미정",ended:"종료"};
// 사용자에게 보이는 탭은 셋이다. 준비 중이 되기 전과 일정 미정은 공개 전이고 관리자에게만 보인다.
export const festivalTabs=["on","preparing","ended"];
export const TAB_LABEL={on:"진행 중",preparing:"준비 중",ended:"종료",waiting:"공개 전"};
const TAB_OF={always:"on",upcoming:"waiting",undated:"waiting"};
export const festivalTab=(event,today)=>{const state=festivalState(event,today);return TAB_OF[state]||state;};
export const isWaiting=(p,today)=>isFestival(p)&&festivalTab(p.event,today)==="waiting";
// 준비 중으로 미리 알리는 날수의 처음 값. 관리자가 기간마다 바꾼다.
export const NOTICE_DAYS=30;
export const FESTIVAL_ID="festival-";
export const isFestival=p=>p?.subcategory===FESTIVAL||!!p?.event;
export const daysBetween=(from,to)=>Math.round((Date.parse(to)-Date.parse(from))/86400000);
// n년 뒤의 같은 날짜. 2월 29일은 평년에 28일로 본다.
export function yearsLater(date,n){
  const year=+date.slice(0,4)+n,leap=year%4===0&&year%100!==0||year%400===0;
  return year+(date.slice(4)==="-02-29"&&!leap?"-02-28":date.slice(4));
}
// date의 앞뒤 회차. 다음 회차를 미리 끝낼 수 있어 그다음 해까지 본다. 반복하지 않으면 한 번뿐이다. closedOn은 그날 이후에 끝나는 첫 회차만 끝낸다.
function runs(period,date){
  const {startsOn,endsOn,yearly,closedOn}=period;
  if(!yearly)return [{startsOn,endsOn,closed:!!closedOn}];
  const now=Math.max(0,+date.slice(0,4)-+startsOn.slice(0,4));
  return [now-1,now,now+1,now+2].filter(n=>n>=0).map(n=>{
    const end=yearsLater(endsOn,n);
    return {startsOn:yearsLater(startsOn,n),endsOn:end,yearly,
      closed:!!closedOn&&end>=closedOn&&(n===0||yearsLater(endsOn,n-1)<closedOn)};
  });
}
const has=(run,date)=>run.startsOn<=date&&date<=run.endsOn;
// 오늘 보여 줄 회차 하나. 상시 운영, 진행 중, 준비 중, 가장 최근에 끝난 회차, 아직 알리지 않은 예정 순이다.
// 끝난 회차에는 다음 회차의 시작일을 nextOn으로 붙인다.
export function festivalRun(event,today=todayInKorea()){
  const periods=event?.periods||[],always=periods.find(x=>x.always);
  if(always&&!always.closedOn)return {state:"always",startsOn:"",endsOn:""};
  const all=periods.filter(x=>!x.always).flatMap(x=>runs(x,today).map(run=>({...run,noticeDays:x.noticeDays||0})));
  const open=all.filter(x=>!x.closed&&x.endsOn>=today).sort((a,b)=>a.startsOn.localeCompare(b.startsOn));
  const on=open.find(x=>has(x,today)),next=open[0];
  if(on)return {...on,state:"on"};
  // 준비 기간은 회차마다 다르다. 더 늦게 여는 회차를 먼저 알릴 수도 있다.
  const soon=open.find(x=>daysBetween(today,x.startsOn)<=x.noticeDays);
  if(soon)return {...soon,state:"preparing"};
  const past=all.filter(x=>x.closed||x.endsOn<today).sort((a,b)=>b.endsOn.localeCompare(a.endsOn));
  const last=past.find(x=>x.startsOn<=today)||(next?null:past[0]);
  if(last)return {...last,state:"ended",nextOn:next?.startsOn||""};
  if(next)return {...next,state:"upcoming"};
  return always?{state:"ended",startsOn:"",endsOn:""}:null;
}
export const festivalState=(event,today)=>festivalRun(event,today)?.state||"undated";
export const isEnded=(p,today)=>!!p?.event&&festivalState(p.event,today)==="ended";
// 그날 열리는지. 기간을 모르는 곳은 막지 않는다. 상시 운영의 쉬는 날은 휴무일로 따로 본다.
export const heldOn=(event,date)=>!event?.periods?.length||
  event.periods.some(x=>x.always?!x.closedOn:runs(x,date).some(run=>!run.closed&&has(run,date)));
// 새 예약을 받는 날인지. 끝난 축제와 공개 전 축제는 날짜와 관계없이 받지 않는다.
export const canBookOn=(p,date)=>!isEnded(p)&&!isWaiting(p)&&heldOn(p?.event,date);
// 지금 열렸거나 다음에 열릴 회차를 관리자가 끝냈는지.
export const isClosed=(period,today=todayInKorea())=>!!period.closedOn&&(!period.yearly||!!runs(period,today).find(run=>run.endsOn>=today)?.closed);
// 추천순일 때의 순서. 진행 중은 곧 끝나는 순(상시 운영은 뒤), 준비 중은 곧 시작하는 순, 종료는 최근에 끝난 순이다.
export function byPeriod(tab,today=todayInKorea()){
  const key=tab==="preparing"?"startsOn":"endsOn",way=tab==="ended"?-1:1;
  const at=p=>festivalRun(p.event,today)?.[key]||(tab==="on"?"9":"");
  return (a,b)=>way*at(a).localeCompare(at(b));
}
