import {fail} from "./fail.js";
import {db,transaction} from "./db.js";
import {writePeriods} from "./tables/festivals.js";
import {eventOf,eventRevision,eventRows} from "./events.js";
import {FESTIVAL,canBookOn} from "../../../web/src/shared/festival.js";
import {koreanDate} from "../../../web/src/shared/koreanDate.js";
// 더는 예약을 받지 않는 날의 결제 대기를 푼다. 이미 확정된 예약은 그대로 둔다.
async function releaseOffDays(c,contentId,event){
  const [holds]=await c.execute("SELECT h.hold_id,s.starts_at FROM booking_offer o JOIN reservation_slot s USING(offer_id) JOIN reservation_hold h USING(slot_id) WHERE o.content_id=? AND h.state='held' ORDER BY s.slot_id FOR UPDATE",[contentId]);
  const festival={subcategory:FESTIVAL,event:event||undefined};
  for(const h of holds)if(!canBookOn(festival,koreanDate(+new Date(h.starts_at))))
    await c.execute("UPDATE reservation_hold SET state='released' WHERE hold_id=? AND state='held'",[h.hold_id]);
}
// 한 축제의 기간을 통째로 바꾼다. next가 없으면 모두 지운다. 이전 값과 새 값은 audit_log에 남긴다.
export function storeEvent(id,next,revision,actor,pool=db){
  if(typeof id!=="string")fail("축제를 찾을 수 없어요.",404);
  return transaction(async c=>{
    const [[place]]=await c.execute("SELECT content_id FROM content WHERE service_id=? FOR UPDATE",[id]);
    if(!place)fail("축제를 찾을 수 없어요.",404);
    const [[{events}]]=await c.execute("SELECT "+eventRows("p.content_id")+" events FROM content p WHERE p.content_id=?",[place.content_id]);
    const before=eventOf(events);
    if(!next&&!before)fail("축제를 찾을 수 없어요.",404);
    if(eventRevision(before)!==(revision??null))fail("다른 관리자가 먼저 고쳤어요. 새로고침해 주세요.",409);
    await writePeriods(c,place.content_id,next);
    await releaseOffDays(c,place.content_id,next);
    await c.execute("INSERT INTO audit_log(actor_id,action,target_type,target_ref,change_data) VALUES(@actor_id,?,'content_event',?,?)",
      [next?"event_save":"event_delete",id,JSON.stringify({actor:actor.loginId??null,before:before??null,after:next})]);
    return next?{id}:{ok:true};
  },actor.id,pool);
}
