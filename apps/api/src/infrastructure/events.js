// 축제·공연의 기간(content_event). 한 줄이 기간 하나이고, 날짜가 모두 빈 줄은 일정 미정이다.
import {createHash} from "node:crypto";
const day=k=>`COALESCE(DATE_FORMAT(e.${k},'%Y-%m-%d'),'')`;
// 콘텐츠의 기간 목록을 읽는 SQL 조각. id는 바깥 질의의 content_id 열이다.
export const eventRows=id=>`(SELECT JSON_ARRAYAGG(JSON_OBJECT('kind',e.event_kind,'startsOn',${day("start_date")},'endsOn',${day("end_date")},
  'yearly',e.yearly_yn,'always',e.always_yn,'closedOn',${day("closed_on")},'noticeDays',e.notice_days)) FROM content_event e WHERE e.content_id=${id})`;
export function eventOf(rows){
  if(!rows?.length)return undefined;
  const periods=rows.filter(x=>x.startsOn||x.always==="Y").sort((a,b)=>a.startsOn.localeCompare(b.startsOn))
    .map(({startsOn,endsOn,yearly,always,closedOn,noticeDays})=>({startsOn,endsOn,yearly:yearly==="Y",always:always==="Y",closedOn,noticeDays:Number(noticeDays)}));
  return {kind:rows.map(x=>x.kind).sort().at(-1),periods};
}
export const eventRevision=event=>event?createHash("sha256").update(JSON.stringify([event.kind,
  event.periods.map(x=>[x.startsOn,x.endsOn,x.yearly,x.always,x.closedOn,x.noticeDays])])).digest("hex"):null;
