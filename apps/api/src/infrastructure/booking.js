// Member reservations for v4.6. All writes serialize on the same UTC slot.
import {randomUUID} from 'node:crypto';
import {db,withSlot,memberSQL} from './db.js';
import {eventOf,eventRows} from './events.js';
import {settings,bookingOpen,requireOpen} from '../modules/reservation/settings.js';
import {canBookOn,heldOn,isEnded} from '../../../web/src/shared/festival.js';
import {koreanDate,koreanMoment} from '../../../web/src/shared/koreanDate.js';
import {getPlace} from '../modules/content/index.js';
import {outcome} from '../modules/recommend/observations.js';
import {bookingEvent,timing} from '../modules/notifications/events.js';
// 축제 기간이 아닌 날에는 새 예약을 받지 않는다. 확정된 예약은 그대로 둔다.
async function eventFor(id,c=db){
  const [rows]=await c.execute('SELECT '+eventRows('p.content_id')+' events FROM content p WHERE p.service_id=?',[id]);
  return eventOf(rows[0]?.events);
}
// 그날 새 예약을 받는지. 기간은 거래 안에서 다시 읽어, 관리자가 방금 바꾼 기간도 지킨다.
const takes=async(place,date,c)=>!!place&&canBookOn({...place,event:await eventFor(place.id,c)},date);
function check(ok){if(!ok)throw Object.assign(Error('예약 조건을 확인해 주세요.'),{status:409});}
function utc(date,time){
  check(/^\d{4}-\d\d-\d\d$/.test(date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time));
  const d=new Date(date+'T'+time+':00+09:00');
  check(Number.isFinite(+d)&&koreanDate(+d)===date);
  return d;
}
const offerFields=`p.service_id placeId,p.content_name name,o.booking_type type,o.unit_price_krw unitPrice,o.min_minutes minMinutes,o.max_minutes maxMinutes,o.prep_minutes prepMinutes,o.capacity`;
const offers=' FROM public_recommendable_content p JOIN booking_offer o USING(content_id) ';
export const usage=`COALESCE((SELECT SUM(h.reserved_units) FROM reservation_hold h WHERE h.slot_id=s.slot_id AND (h.state='consumed' OR (h.state='held' AND h.expires_at>UTC_TIMESTAMP(3)))),0)`;
// 사업자가 뺀 시각의 회차 줄은 남아 있어도 내보내지 않는다.
const listed="EXISTS (SELECT 1 FROM offer_time t WHERE t.offer_id=o.offer_id AND t.start_time=TIME(s.starts_at+INTERVAL 9 HOUR))";
const active=` WHERE o.is_active=1 AND s.starts_at>UTC_TIMESTAMP(3) AND ${listed} `;
export async function decorate(items){
  if(!bookingOpen())return items;
  const [rows]=await db.query('SELECT '+offerFields+',s.starts_at,s.capacity slotCapacity,s.capacity-s.blocked_units-'+usage+' remaining'+offers+'JOIN reservation_slot s USING(offer_id)'+active+' AND s.starts_at<UTC_TIMESTAMP(3)+INTERVAL 31 DAY ORDER BY s.starts_at');
  const byId=new Map(),places=new Map(items.map(p=>[p.id,p]));
  for(const x of rows){
    if(!canBookOn(places.get(x.placeId),koreanMoment(x.starts_at).date))continue;
    if(+x.remaining<=0||x.type==='exclusive'&&+x.remaining!==x.slotCapacity)continue;
    if(!byId.has(x.placeId))byId.set(x.placeId,{price:Number(x.unitPrice),priceUnit:x.type,experienceMinutes:+x.maxMinutes,nextSlot:{...koreanMoment(x.starts_at),remaining:+x.remaining}});
  }
  return items.map(p=>({...p,...byId.get(p.id)}));
}
export async function details(id){
  if(!bookingOpen())return null;
  const [rows]=await db.execute('SELECT '+offerFields+offers+'WHERE o.is_active=1 AND p.service_id=?',[id]);
  const o=rows[0];const p=o&&await getPlace(id);return p&&!isEnded(p)?{...o,...settings.get(id),partner:{name:o.name},kind:'reservation',paymentType:'시연 결제'}:null;
}
const slotRow=x=>({time:koreanMoment(x.starts_at).time,capacity:x.capacity,remaining:x.type==='exclusive'&&+x.remaining!==x.capacity?0:Math.max(0,+x.remaining)});
// 회차 줄은 31일 앞까지만 미리 있다. 더 먼 날의 줄은 예약하거나 사업자가 관리할 때 만든다.
let ahead=async()=>{};
export const fillWith=work=>{ahead=work;};
// 하루의 회차. 아직 줄이 없는 회차는 설정한 정원 그대로 비어 있다. 조회만으로 줄을 만들지 않는다.
const at='TIMESTAMP(CAST(? AS DATE),t.start_time)-INTERVAL 9 HOUR';
const daySlots=at+' starts_at,COALESCE(s.capacity,o.capacity) capacity,o.booking_type type,COALESCE(s.capacity-s.blocked_units,o.capacity)-'+usage+' remaining'+offers+
  'JOIN offer_time t USING(offer_id) LEFT JOIN reservation_slot s ON s.offer_id=o.offer_id AND s.starts_at='+at+' WHERE o.is_active=1 AND '+at+'>UTC_TIMESTAMP(3)';
export async function slots(id,date){
  utc(date,'00:00');
  const place=await getPlace(id);
  // 공개하지 않은 곳은 회차 시각과 정원도 알리지 않는다.
  if(!place||!bookingOpen()||!settings.has(id))return [];
  const [rows]=await db.execute('SELECT '+daySlots+' AND p.service_id=? ORDER BY t.start_time',[date,date,date,id]);
  const open=await takes(place,date);
  return rows.map(slotRow).map(x=>open?x:{...x,remaining:0});
}
// One query for a whole day. Callers compare many places and must not query each one.
export async function slotsOn(date){
  utc(date,'00:00');
  const byPlace=new Map();
  if(!bookingOpen())return byPlace;
  const [rows]=await db.execute('SELECT p.service_id placeId,'+eventRows('p.content_id')+' events,'+daySlots+' ORDER BY t.start_time',[date,date,date]);
  for(const x of rows){
    if(!heldOn(eventOf(x.events),date))continue;
    if(!byPlace.has(x.placeId))byPlace.set(x.placeId,[]);
    byPlace.get(x.placeId).push(slotRow(x));
  }
  return byPlace;
}
const joins=' FROM reservation_hold h JOIN reservation_slot s USING(slot_id) JOIN booking_offer o USING(offer_id) JOIN content p USING(content_id) JOIN booking_owner b USING(owner_id) LEFT JOIN reservation r USING(hold_id) ';
export async function list(owner,c=db){
  const [rows]=await c.execute(`SELECT r.service_id id,h.service_id holdId,p.service_id placeId,h.name_snapshot name,h.quantity,h.amount_krw amount,h.min_minutes,h.max_minutes,h.prep_minutes,s.starts_at,r.status,r.cancel_reason cancelReason,r.created_at createdAt,r.payment_service_id pid,r.payment_status paid,r.refunded_krw refunded${joins} WHERE b.member_id=${memberSQL} AND r.reservation_id IS NOT NULL ORDER BY r.created_at DESC`,[owner]);
  return rows.map(({starts_at,pid,paid,refunded,amount,min_minutes,max_minutes,prep_minutes,...r})=>({...r,...koreanMoment(starts_at),kind:'reservation',amount:+amount,duration:{min:min_minutes,max:max_minutes,prep:prep_minutes},payment:{id:pid,status:paid,amount:+amount,refunded:+refunded,method:'simulation'}}));
}
export async function hold(owner,b){
  requireOpen();
  const q=Number(b.quantity),start=utc(b.date,b.time);
  check(b.accept===true&&Number.isInteger(q)&&q>=1&&q<=100&&/^[\w-]{8,100}$/.test(b.requestId||''));
  const place=await getPlace(b.placeId);
  check(place&&+start>Date.now()&&settings.get(b.placeId)?.times.includes(b.time));
  await ahead(b.placeId,b.date);
  return withSlot(b.placeId,start,owner,async(c,s)=>{
    check(+start>Date.now()&&await takes(place,b.date,c));
    const [[o]]=await c.execute('SELECT '+offerFields+offers+'WHERE o.is_active=1 AND o.offer_id=? AND EXISTS (SELECT 1 FROM offer_time t WHERE t.offer_id=o.offer_id AND t.start_time=?)',[s.offer_id,b.time]);
    // 화면을 연 뒤에 사업자가 뺀 시각은 받지 않는다. 회차 줄은 남아 있어도 된다.
    check(o&&(!('expectedPrice' in b)||(+o.unitPrice===b.expectedPrice&&o.type===b.expectedType)));
    await c.execute(`INSERT INTO booking_owner(member_id) VALUES(${memberSQL}) ON DUPLICATE KEY UPDATE member_id=VALUES(member_id)`,[owner]);
    const [[user]]=await c.execute(`SELECT owner_id FROM booking_owner WHERE member_id=${memberSQL}`,[owner]);
    await c.execute("UPDATE reservation_hold SET state='expired' WHERE slot_id=? AND state='held' AND expires_at<=UTC_TIMESTAMP(3)",[s.slot_id]);
    const [busy]=await c.execute("SELECT * FROM reservation_hold WHERE slot_id=? AND state IN ('consumed','held') FOR UPDATE",[s.slot_id]);
    const old=busy.find(x=>x.owner_id===user.owner_id);
    const units=o.type==='exclusive'?s.capacity:q,amount=+o.unitPrice*(o.type==='exclusive'?1:q);
    const id=old?.service_id||randomUUID(),expires=old?+old.expires_at:Date.now()+300000;
    if(old){
      check(old.request_id===b.requestId&&old.quantity===q&&+old.amount_krw===amount);
      if(old.state==='consumed')return {record:(await list(owner,c)).find(x=>x.holdId===id)};
    }else{
      check(q<=s.capacity&&units+s.blocked_units+busy.reduce((n,h)=>n+h.reserved_units,0)<=s.capacity);
      await c.execute(`INSERT INTO reservation_hold(service_id,owner_id,slot_id,request_id,quantity,reserved_units,booking_type,unit_price_krw,amount_krw,name_snapshot,min_minutes,max_minutes,prep_minutes,policy_snapshot,expires_at,state) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'시작 전 취소 가능',?,'held')`,[id,user.owner_id,s.slot_id,b.requestId,q,units,o.type,o.unitPrice,amount,o.name,o.minMinutes,o.maxMinutes,o.prepMinutes,new Date(expires)]);
    }
    return {id,placeId:b.placeId,name:o.name,date:b.date,time:b.time,quantity:q,amount,expires,kind:'reservation',paymentType:'시연 결제',duration:{min:o.minMinutes,max:o.maxMinutes,prep:o.prepMinutes}};
  });
}
export async function change(owner,id,action,reason=null){
  if(action==='pay')requireOpen();
  check(['pay','release','cancel'].includes(action)&&(!reason||typeof reason==='string'&&reason.length<=200));
  const sql='SELECT p.service_id placeId,s.starts_at,h.hold_id,h.state,h.expires_at,r.reservation_id,r.status'+joins+'WHERE b.member_id='+memberSQL+' AND '+(action==='cancel'?'r':'h')+'.service_id=?';
  const [[ref]]=await db.execute(sql,[owner,id]);check(ref);
  const place=action==='pay'?await getPlace(ref.placeId):null;
  let event;
  const result=await withSlot(ref.placeId,ref.starts_at,owner,async(c,s)=>{
    const [[h]]=await c.execute(sql+' AND s.slot_id=? FOR UPDATE',[owner,id,s.slot_id]);check(h);
    if(action==='release'){
      await c.execute("UPDATE reservation_hold SET state='released' WHERE hold_id=? AND state='held'",[h.hold_id]);return {ok:true};
    }
    let rid=h.reservation_id;
    if(action==='pay'&&!rid){
      check(h.state==='held'&&+h.expires_at>Date.now()&&+h.starts_at>Date.now()&&await takes(place,koreanMoment(h.starts_at).date,c));
      const [[valid]]=await c.execute('SELECT o.offer_id'+offers+'WHERE o.is_active=1 AND o.offer_id=?',[s.offer_id]);check(valid);
      const [r]=await c.execute('INSERT INTO reservation(service_id,hold_id,payment_service_id) VALUES(?,?,?)',[randomUUID(),h.hold_id,randomUUID()]);
      rid=r.insertId;event='confirmed';
      await c.execute("UPDATE reservation_hold SET state='consumed' WHERE hold_id=?",[h.hold_id]);
    }else if(action==='cancel'){
      check(h.status==='confirmed'&&+h.starts_at>Date.now());
      await c.execute("UPDATE reservation r JOIN reservation_hold h USING(hold_id) SET r.status='cancelled',r.cancel_reason=?,r.payment_status='refunded_demo',r.refunded_krw=h.amount_krw,h.state='cancelled' WHERE r.reservation_id=?",[reason,rid]);
      event='cancelled';
    }
    if(event)await c.execute('INSERT INTO reservation_history(reservation_id,status,actor_id,reason) VALUES(?,?,@actor_id,?)',[rid,event,reason]);
    return (await list(owner,c)).find(r=>action==='cancel'?r.id===id:r.holdId===id);
  });
  if(event){
    outcome(owner,ref.placeId,event);
    // 예약은 이미 저장됐다. 알림을 만들지 못해도 실패로 알리지 않는다.
    await notify(result.id).catch(()=>console.warn('[db] 예약 알림을 만들지 못했습니다.'));
  }
  return result;
}
export function block(id,b,actor){
  return withSlot(id,utc(b.date,b.time),actor,async(c,s)=>{
    const delta=Number(b.quantity)*(b.action==='block'?1:-1);
    check(['block','unblock'].includes(b.action)&&Number.isInteger(delta)&&Number(b.quantity)>0&&+s.starts_at>Date.now());
    const [[x]]=await c.execute('SELECT '+usage+' used,o.booking_type kind FROM reservation_slot s JOIN booking_offer o USING(offer_id) WHERE s.slot_id=?',[s.slot_id]);
    const n=s.blocked_units+delta;
    check(n>=0&&n+Number(x.used)<=s.capacity&&(x.kind!=='exclusive'||n===0||n===s.capacity));
    await c.execute('UPDATE reservation_slot SET blocked_units=? WHERE slot_id=?',[n,s.slot_id]);
    return {ok:true};
  });
}

// 사업자와 관리자가 보는 예약. 누가 예약했는지는 알림을 보낼 때만 붙인다.
export async function ledger(place=null,where="1",owners=false,c=db){
  const [rows]=await c.query(`SELECT r.service_id id,p.service_id placeId,h.name_snapshot name,h.quantity,h.amount_krw amount,h.min_minutes lo,h.max_minutes hi,h.prep_minutes prep,s.starts_at,r.status,r.cancel_reason cancelReason,
    m.service_id owner,(SELECT JSON_ARRAYAGG(JSON_OBJECT('n',x.history_id,'status',x.status,'at',x.created_at,'reason',x.reason,'actor',a.login_id)) FROM reservation_history x LEFT JOIN \`member\` a ON a.member_id=x.actor_id WHERE x.reservation_id=r.reservation_id) history
    ${joins} LEFT JOIN \`member\` m ON m.member_id=b.member_id WHERE r.reservation_id IS NOT NULL AND (? IS NULL OR p.service_id=?) AND ${where} ORDER BY r.created_at DESC`,[place,place]);
  return rows.map(({starts_at,history,lo,hi,prep,owner,cancelReason,...r})=>{
    const record={...r,...(cancelReason?{cancelReason}:{}),...(owners?{owner}:{}),...koreanMoment(starts_at),amount:Number(r.amount),kind:"reservation",duration:{min:lo,max:hi,prep},history:(history||[]).sort((a,b)=>a.n-b.n).map(({n,...x})=>({...x,at:new Date(x.at.replace(' ','T')+'Z').toISOString()}))};
    return {...record,...timing(record)};
  });
}
export async function notify(id){
  const [r]=await ledger(null,"r.service_id="+db.escape(id),true);
  if(r)bookingEvent(r);
}
