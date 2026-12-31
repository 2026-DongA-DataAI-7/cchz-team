// Place statistics for administrators, made only from members who agreed to this use.
// The answer never contains a member, a time of day, or a group smaller than MIN_PEOPLE.
import {db} from "../../infrastructure/db.js";
import {fail} from "../identity/index.js";
import {management} from "../content/index.js";
import {recentActivity} from "../recommend/observations.js";
import {STATS_VERSIONS,consentedSince} from "../activity/preferences.js";
import {KST,koreanDate} from "../../../../web/src/shared/koreanDate.js";
export const MIN_PEOPLE=5;
const DAY=86400000,WINDOW=30;
// The last 30 finished Korean days. The result stays the same until the next midnight.
export function period(now=Date.now()){
  const end=Math.floor((now+KST)/DAY)*DAY-KST;
  return {start:end-WINDOW*DAY,end,from:koreanDate(end-WINDOW*DAY),to:koreanDate(end-1)};
}
// Daily and weekly statistics count the same people: active members who agreed to a wording that covers
// statistics, and only what they did after that yes.
export const COUNTED=`m.account_status='active' AND m.role='member' AND m.interest_enabled=1
  AND m.interest_version IN (${STATS_VERSIONS.join()}) AND e.created_at>=m.interest_consented_at`;
const SQL=`SELECT c.service_id id,c.content_name name,e.event_type type,COUNT(*) total,COUNT(DISTINCT e.member_id) people
  FROM activity_event e JOIN \`member\` m USING(member_id) JOIN content c USING(content_id)
  WHERE e.created_at>=? AND e.created_at<? AND ${COUNTED}
  GROUP BY c.content_id,c.service_id,c.content_name,e.event_type HAVING people>=${MIN_PEOPLE}`;
export function group(rows){
  const places=new Map();
  for(const r of rows){
    // The driver returns BIGINT values as strings.
    const total=Number(r.total),people=Number(r.people);
    if(people<MIN_PEOPLE)continue;
    if(!places.has(r.id))places.set(r.id,{id:r.id,name:r.name,counts:{}});
    places.get(r.id).counts[r.type]={total,people};
  }
  const views=p=>p.counts.view?.people||0;
  return [...places.values()].sort((a,b)=>views(b)-views(a)||a.id.localeCompare(b.id));
}
async function fromMemory(){
  const names=new Map((await management()).map(p=>[p.id,p.name])),rows=new Map();
  for(const {owner,id,action,at} of recentActivity()){
    const since=consentedSince(owner);
    if(since===null||at<since)continue;
    const key=id+"\n"+action;
    if(!rows.has(key))rows.set(key,{id,name:names.get(id)||id,type:action,total:0,members:new Set()});
    const row=rows.get(key);row.total++;row.members.add(owner);
  }
  return [...rows.values()].map(({members,...r})=>({...r,people:members.size}));
}
let saved;
// Calculated on the first request of a Korean day. There is no timer, and requests at the same moment share one query.
function daily(){
  const span=period();
  if(saved?.to===span.to)return saved.work;
  const work=db.query(SQL,[new Date(span.start),new Date(span.end)])
    .then(([rows])=>({from:span.from,to:span.to,updatedAt:new Date().toISOString(),places:group(rows)}));
  const mine=saved={to:span.to,work};
  // A failed calculation is not kept for the rest of the day.
  work.catch(()=>{if(saved===mine)saved=null;});
  return work;
}
export async function placeInsights(limit){
  const n=limit==null?100:Number(limit);
  if(!Number.isInteger(n)||n<1||n>500)fail("개수는 1~500으로 입력하세요.");
  // Memory mode keeps one day at most and is only for trying the screen flow.
  const data=db?await daily():{from:koreanDate(Date.now()-DAY),to:koreanDate(Date.now()),updatedAt:new Date().toISOString(),places:group(await fromMemory())};
  return {...data,basis:"consented_members",minPeople:MIN_PEOPLE,placeCount:data.places.length,places:data.places.slice(0,n)};
}
