// 사업자의 예약 설정과 하루 관리. 자리를 바꾸는 일은 모두 reservation_slot 줄을 잠그고 한다.
import {db,transaction,withSlot,memberSQL,placeSQL} from "./db.js";
import {block,fillWith,ledger,notify,usage} from "./booking.js";
import {settings,requireOpen} from "../modules/reservation/settings.js";
import {readSettings,startMinutes} from "../modules/reservation/rules.js";
import {getPlace} from "../modules/content/index.js";
import {record,fail} from "../modules/identity/index.js";
import {timing,remind} from "../modules/notifications/events.js";
import {eligibleOffer} from "../modules/reservation/eligibility.js";
import {isOperating,isPaused} from "../../../web/src/shared/placePolicy.js";
import {canBookOn} from "../../../web/src/shared/festival.js";
import {koreanDate,koreanMoment} from "../../../web/src/shared/koreanDate.js";
const DAY=86400000,AHEAD=31;
const moment=(date,time)=>new Date(date+"T"+time+":00+09:00");
export async function loadOffers(){
  const [rows]=await db.query(`SELECT p.service_id id,o.booking_type type,o.capacity,o.unit_price_krw unitPrice,o.min_minutes minMinutes,o.max_minutes maxMinutes,o.prep_minutes prepMinutes,
    TIME_FORMAT(o.open_time,'%H:%i') start,TIME_FORMAT(o.close_time,'%H:%i') end,(SELECT JSON_ARRAYAGG(TIME_FORMAT(t.start_time,'%H:%i')) FROM offer_time t WHERE t.offer_id=o.offer_id) times
    FROM booking_offer o JOIN content p USING(content_id) WHERE o.is_active=1`);
  for(const {id,times,...o} of rows)settings.set(id,{...o,unitPrice:Number(o.unitPrice),times:(times||[]).sort()});
}
// 회차 줄은 설정한 시각대로 앞으로 31일을 미리 만들고, 더 먼 날은 예약하거나 사업자가 그 날짜를 열 때 만든다.
export async function fillSlots(from=koreanDate(Date.now()),days=AHEAD,id=null,c=db){
  await c.execute(`INSERT INTO reservation_slot(offer_id,starts_at,capacity)
    WITH RECURSIVE d(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM d WHERE n<?)
    SELECT x.offer_id,x.at,x.capacity FROM (SELECT o.offer_id,TIMESTAMP(DATE_ADD(?,INTERVAL d.n DAY),t.start_time)-INTERVAL 9 HOUR at,o.capacity
      FROM booking_offer o JOIN offer_time t USING(offer_id) JOIN d WHERE o.is_active=1 AND (? IS NULL OR o.content_id=${placeSQL})) x
    LEFT JOIN reservation_slot s ON s.offer_id=x.offer_id AND s.starts_at=x.at WHERE s.slot_id IS NULL
    ON DUPLICATE KEY UPDATE capacity=reservation_slot.capacity`,[days-1,from,id,id]);
}
fillWith(async(id,date)=>{
  if(+moment(date,"00:00")>=Date.now()+(AHEAD-1)*DAY)await fillSlots(date,1,id);
});
const offerOf=(p,cfg)=>({placeId:p.id,kind:"reservation",...cfg,paymentType:"시연 결제",partner:{name:p.name}});
async function open(id){
  const p=await getPlace(id);
  return p&&settings.has(id)&&!isPaused(p)?p:null;
}
// 2월 31일처럼 없는 날짜도 거른다.
function checkDay(date){
  const at=/^\d{4}-\d{2}-\d{2}$/.test(date||"")?new Date(date+"T00:00:00Z"):NaN;
  if(!Number.isFinite(+at)||at.toISOString().slice(0,10)!==date)fail("날짜를 확인하세요.");
}
export async function day(id,date){
  checkDay(date);
  const place=await open(id),cfg=settings.get(id);
  if(!cfg)fail("예약 설정이 필요해요.",404);
  const reservations=(await ledger(id)).filter(r=>r.date===date);
  if(!place)return {offer:{...offerOf({id,name:reservations[0]?.name||""},cfg),readonly:true},slots:[],reservations};
  if(date>=koreanDate(Date.now()))await fillSlots(date,1,id);
  const from=moment(date,"00:00"),[rows]=await db.execute(`SELECT s.starts_at,s.capacity,s.blocked_units blocked,${usage} used,
    COALESCE((SELECT SUM(h.reserved_units) FROM reservation_hold h WHERE h.slot_id=s.slot_id AND h.state='consumed'),0) confirmed
    FROM reservation_slot s JOIN booking_offer o USING(offer_id) WHERE o.content_id=${placeSQL} AND s.starts_at>=? AND s.starts_at<? ORDER BY s.starts_at`,[id,from,new Date(+from+DAY)]);
  const off=!canBookOn(place,date);
  const slots=rows.map(r=>({...r,...koreanMoment(r.starts_at)})).filter(r=>cfg.times.includes(r.time)).map(r=>{
    const confirmed=Number(r.confirmed),holding=Number(r.used)-confirmed,past=+new Date(r.starts_at)<=Date.now();
    return {time:r.time,capacity:r.capacity,confirmed,holding,blocked:r.blocked,past,off,remaining:past||off?0:Math.max(0,r.capacity-confirmed-holding-r.blocked)};
  });
  return {offer:offerOf(place,cfg),slots,reservations};
}
export async function adjust(id,b,actor){
  if(!await open(id)||!settings.get(id).times.includes(b.time))fail("잘못된 회차");
  checkDay(b.date);
  await fillSlots(b.date,1,id);
  if(b.action!=="capacity"){
    await block(id,b,actor);
    return day(id,b.date);
  }
  const n=Number(b.quantity);
  await withSlot(id,moment(b.date,b.time),actor,async(c,s)=>{
    if(+new Date(s.starts_at)<=Date.now())fail("지난 회차는 수정할 수 없습니다.");
    const [[x]]=await c.execute(`SELECT ${usage} used,o.booking_type kind FROM reservation_slot s JOIN booking_offer o USING(offer_id) WHERE s.slot_id=?`,[s.slot_id]);
    if(!Number.isInteger(n)||n<1||n>100||n<Number(x.used)+s.blocked_units||x.kind==="exclusive"&&Number(x.used))fail("기존 예약·결제 대기·차단 인원은 보호됩니다.",409);
    if(x.kind==="exclusive"&&s.blocked_units)fail("전체 차단을 먼저 해제하세요.",409);
    await c.execute("UPDATE reservation_slot SET capacity=? WHERE slot_id=?",[n,s.slot_id]);
  });
  return day(id,b.date);
}
// 이미 잡힌 예약, 결제 대기, 외부 차단과 어긋나는 설정은 받지 않는다.
async function conflicts(c,offer,n){
  const [slots]=await c.execute(`SELECT s.*,${usage} used FROM reservation_slot s WHERE s.offer_id=? AND s.starts_at>UTC_TIMESTAMP(3) FOR UPDATE`,[offer.offer_id]);
  const [kept]=await c.execute(`SELECT h.slot_id,MAX(h.max_minutes+h.prep_minutes) minutes FROM reservation_hold h JOIN reservation_slot s USING(slot_id)
    WHERE s.offer_id=? AND s.starts_at>UTC_TIMESTAMP(3) AND (h.state='consumed' OR (h.state='held' AND h.expires_at>UTC_TIMESTAMP(3))) GROUP BY h.slot_id`,[offer.offer_id]);
  const length=new Map(kept.map(x=>[x.slot_id,Number(x.minutes)]));
  for(const s of slots){
    const used=Number(s.used),{date,time}=koreanMoment(s.starts_at),capacity=s.capacity===offer.capacity?n.capacity:s.capacity;
    if(!used&&!s.blocked_units)continue;
    const minutes=length.get(s.slot_id)||0,next=n.times.find(t=>t>time);
    if(minutes>n.maxMinutes+n.prepMinutes&&startMinutes(time)+minutes>startMinutes(next||n.end))fail(date+" "+time+" 기존 예약 소요 시간과 겹칩니다.",409);
    if(!n.times.includes(time)||n.type!==offer.booking_type||capacity<used+s.blocked_units||offer.booking_type==="exclusive"&&capacity!==s.capacity)
      fail(date+" "+time+" 예약·결제 대기·외부 차단과 충돌합니다. 이 회차와 필요 정원을 유지하세요.",409);
  }
}
export async function configure(id,b,actor){
  requireOpen();
  const p=await getPlace(id);
  if(!p||!eligibleOffer(p)||isPaused(p)||!isOperating(p))fail("예약 설정 가능한 공개 사업장이 아닙니다.");
  const n=readSettings(b),old=settings.get(id);
  await transaction(async c=>{
    const [[place]]=await c.execute("SELECT content_id id FROM content WHERE service_id=? FOR UPDATE",[id]);
    const [[offer]]=await c.execute("SELECT * FROM booking_offer WHERE content_id=? FOR UPDATE",[place.id]);
    const values=[n.type,n.capacity,n.unitPrice,n.minMinutes,n.maxMinutes,n.prepMinutes,n.start,n.end];
    if(offer){
      await conflicts(c,offer,n);
      await c.execute("UPDATE booking_offer SET booking_type=?,capacity=?,unit_price_krw=?,min_minutes=?,max_minutes=?,prep_minutes=?,open_time=?,close_time=?,is_active=1 WHERE offer_id=?",[...values,offer.offer_id]);
      // 날짜별로 따로 정한 정원은 그대로 둔다.
      await c.execute("UPDATE reservation_slot SET capacity=? WHERE offer_id=? AND starts_at>UTC_TIMESTAMP(3) AND capacity=? AND blocked_units<=?",[n.capacity,offer.offer_id,offer.capacity,n.capacity]);
      await c.execute("DELETE FROM offer_time WHERE offer_id=?",[offer.offer_id]);
    }else await c.execute("INSERT INTO booking_offer(booking_type,capacity,unit_price_krw,min_minutes,max_minutes,prep_minutes,open_time,close_time,content_id) VALUES(?,?,?,?,?,?,?,?,?)",[...values,place.id]);
    for(const time of n.times)await c.execute("INSERT INTO offer_time(offer_id,start_time) SELECT offer_id,? FROM booking_offer WHERE content_id=?",[time,place.id]);
    await fillSlots(undefined,AHEAD,id,c);
  },actor.id);
  settings.set(id,n);
  if(old?.unitPrice!==n.unitPrice)record(actor,"가격 변경",id,{target_type:"booking_offer",before_price:old?.unitPrice??null,after_price:n.unitPrice});
  return offerOf(p,n);
}
export async function priceOverride(p,value,actor){
  const cfg=settings.get(p.id);
  if(!cfg||!Number.isInteger(value)||value<1||value>10000000)fail("예약 단가를 확인하세요.");
  await transaction(c=>c.execute(`UPDATE booking_offer SET unit_price_krw=? WHERE content_id=${placeSQL}`,[value,p.id]),actor.id);
  settings.set(p.id,{...cfg,unitPrice:value});
  if(cfg.unitPrice!==value)record(actor,"가격 변경",p.id,{target_type:"booking_offer",before_price:cfg.unitPrice,after_price:value});
}
// 비공개나 휴업으로 바뀐 곳의 결제 대기를 푼다. 확정된 예약은 그대로 둔다.
export const releasePending=id=>transaction(async c=>{
  const [slots]=await c.execute(`SELECT s.slot_id id FROM reservation_slot s JOIN booking_offer o USING(offer_id) WHERE o.content_id=${placeSQL} AND s.starts_at>UTC_TIMESTAMP(3) ORDER BY s.slot_id FOR UPDATE`,[id]);
  if(slots.length)await c.query("UPDATE reservation_hold SET state='released' WHERE state='held' AND slot_id IN (?)",[slots.map(s=>s.id)]);
});
export async function complete(id,b,actor){
  const reason=String(b.reason||"").trim();
  const r=(await ledger(id)).find(x=>x.id===b.id);
  const fixing=r?.status==="no_show"&&b.status==="completed"&&["root","admin"].includes(actor?.role)&&b.correction===true;
  if(!r||r.status!=="confirmed"&&!fixing||!["completed","no_show"].includes(b.status))fail("완료 처리 불가",409);
  if(!timing(r).canFinish)fail("등록된 체험 종료 시각 이후에만 처리할 수 있습니다.",409);
  if(!reason||reason.length>200)fail("처리 사유를 입력하세요.");
  await withSlot(id,moment(r.date,r.time),actor.id,async c=>{
    const [done]=await c.execute("UPDATE reservation SET status=? WHERE service_id=? AND status=?",[b.status,r.id,r.status]);
    if(!done.affectedRows)fail("완료 처리 불가",409);
    await c.execute(`INSERT INTO reservation_history(reservation_id,status,actor_id,reason) SELECT reservation_id,?,${memberSQL},? FROM reservation WHERE service_id=?`,[b.status,actor.id,reason,r.id]);
  });
  await notify(r.id).catch(()=>console.warn("[db] 예약 알림을 만들지 못했습니다."));
  return (await ledger(id)).find(x=>x.id===r.id);
}
export async function sweep(){
  const rows=await ledger(null,"r.status='confirmed' AND s.starts_at<UTC_TIMESTAMP(3)+INTERVAL 1 DAY",true);
  remind(rows);
}
export function startBooking(){
  const quietly=work=>()=>work().catch(e=>console.warn("[db] 예약 정리를 다음에 다시 합니다.",e.code||""));
  setInterval(quietly(sweep),60000).unref();
  setInterval(quietly(()=>fillSlots()),3600000).unref();
  return Promise.all([fillSlots(),sweep()]);
}
