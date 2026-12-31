// Weekly place statistics that outlive the raw records. One row says how often an action
// happened at a place in one Korean week and how many different members did it.
import {db,transaction} from "../../infrastructure/db.js";
import {fail} from "../identity/index.js";
import {MIN_PEOPLE,COUNTED} from "./index.js";
import {KST,koreanDate,koreanMidnight as midnight} from "../../../../web/src/shared/koreanDate.js";
// Older finished weeks are not calculated any more. Losing real statistics this way is written to the log.
export const MAX_BACKFILL_WEEKS=8;
const HOUR=3600000,WEEK=7*24*HOUR;
// 1970-01-05 was a Monday.
const MONDAY=4*24*HOUR;
// The start of the newest week that is over. One hour is left for writes that were still running at midnight.
export function lastWeek(now=Date.now()){
  return koreanDate(Math.floor((now-HOUR+KST-MONDAY)/WEEK)*WEEK+MONDAY-KST-WEEK);
}
const DAY_SQL="DATE(e.created_at + INTERVAL 9 HOUR)";
// Existing rows keep their numbers: the update writes the old value back, unlike INSERT IGNORE it hides no other error.
export const WEEKLY_SQL=`INSERT INTO content_activity_stats (content_id,period_start,event_type,event_count,member_count)
  SELECT e.content_id,${DAY_SQL} - INTERVAL WEEKDAY(${DAY_SQL}) DAY AS week,e.event_type,COUNT(*),COUNT(DISTINCT e.member_id)
  FROM activity_event e JOIN \`member\` m USING(member_id)
  WHERE e.created_at>=? AND e.created_at<? AND ${COUNTED}
  GROUP BY e.content_id,week,e.event_type HAVING COUNT(DISTINCT e.member_id)>=${MIN_PEOPLE}
  ORDER BY e.content_id,week,e.event_type
  ON DUPLICATE KEY UPDATE event_count=content_activity_stats.event_count`;
// Weeks that had enough people but are too old to be stored now. A week without a row proves nothing by itself,
// because a week with fewer than MIN_PEOPLE never gets one.
const LOST_SQL=`SELECT COUNT(DISTINCT week) weeks FROM (SELECT ${DAY_SQL} - INTERVAL WEEKDAY(${DAY_SQL}) DAY AS week
  FROM activity_event e JOIN \`member\` m USING(member_id) WHERE e.created_at>=? AND e.created_at<? AND ${COUNTED}
  GROUP BY e.content_id,week,e.event_type HAVING COUNT(DISTINCT e.member_id)>=${MIN_PEOPLE}) x`;
// Adds the finished weeks after the newest stored one, at most MAX_BACKFILL_WEEKS of them.
// Returns the newest finished week when a calculation ran, or null when nothing was left to do.
export async function storeWeeks(now=Date.now(),pool=db){
  if(!pool)return null;
  const week=lastWeek(now);
  const [[{newest}]]=await pool.query("SELECT DATE_FORMAT(MAX(period_start),'%Y-%m-%d') newest FROM content_activity_stats");
  if(newest>=week)return null;
  const next=newest?midnight(newest)+WEEK:0,from=Math.max(next,midnight(week)-(MAX_BACKFILL_WEEKS-1)*WEEK);
  if(next<from){
    const [[{weeks}]]=await pool.query(LOST_SQL,[new Date(next),new Date(from)]);
    if(Number(weeks))console.warn(`Weekly statistics: ${weeks} finished week(s) before ${koreanDate(from)} were not stored, only the last ${MAX_BACKFILL_WEEKS} weeks are`);
  }
  await transaction(c=>c.execute(WEEKLY_SQL,[new Date(from),new Date(midnight(week)+WEEK)]),null,pool);
  return week;
}
let done=null,running=false;
async function check(){
  const week=lastWeek();
  if(running||done===week)return;
  running=true;
  try{await storeWeeks();done=week;}
  catch(e){console.error("Weekly statistics failed",e.code||"unknown");}
  finally{running=false;}
}
// Runs at start and then looks once an hour. A failure is tried again an hour later.
export function startWeekly(){
  if(!db)return;
  check();
  setInterval(check,HOUR).unref();
}
export async function weeklyInsights(place,weeks){
  const n=weeks==null?12:Number(weeks);
  if(typeof place!=="string"||!place||place.length>100)fail("장소를 확인해 주세요.");
  if(!Number.isInteger(n)||n<1||n>52)fail("주 수는 1~52로 입력하세요.");
  const to=lastWeek(),from=koreanDate(midnight(to)-(n-1)*WEEK);
  const [rows]=db?await db.execute(`SELECT DATE_FORMAT(s.period_start,'%Y-%m-%d') week,s.event_type type,s.event_count total,s.member_count people
    FROM content_activity_stats s JOIN content c USING(content_id)
    WHERE c.service_id=? AND s.period_start BETWEEN ? AND ? ORDER BY s.period_start,s.event_type`,[place,from,to]):[[]];
  const found=new Map();
  for(const r of rows){
    if(!found.has(r.week))found.set(r.week,{from:r.week,to:koreanDate(midnight(r.week)+WEEK-1),counts:{}});
    found.get(r.week).counts[r.type]={total:Number(r.total),people:Number(r.people)};
  }
  // A missing week or action means "none or fewer than minPeople", and people cannot be added up across weeks.
  return {id:place,from,to:koreanDate(midnight(to)+WEEK-1),basis:"consented_members",minPeople:MIN_PEOPLE,weeks:[...found.values()]};
}
