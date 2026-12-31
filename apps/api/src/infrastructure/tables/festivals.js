// 관리자가 새로 올린 축제. 장소와 기간은 표에 나눠 담고, 화면이 쓰는 원문은 app_record에 둔다.
import {memberSQL} from "../db.js";
import {record} from "../kept.js";
import {saveContent} from "./shops.js";
const own=record("festival"),yn=v=>v?"Y":"N",CATEGORY="축제/공연";
// 한 축제의 기간을 통째로 바꾼다. event가 없으면 모두 지운다.
export async function writePeriods(c,contentId,event){
  await c.execute("DELETE FROM content_event WHERE content_id=?",[contentId]);
  for(const p of event?.periods||[])
    await c.execute("INSERT INTO content_event(content_id,event_kind,start_date,end_date,yearly_yn,always_yn,closed_on,notice_days) VALUES(?,?,?,?,?,?,?,?)",
      [contentId,event.kind,p.startsOn||null,p.endsOn||null,yn(p.yearly),yn(p.always),p.closedOn||null,p.noticeDays]);
}
export const festivals={
  ...own,
  async save(c,id,x){
    await c.execute(`SET @actor_id=${memberSQL}`,[x.updatedBy??null]);
    const content=await saveContent(c,{...x,category:CATEGORY,subcategory:CATEGORY,photos:[],info:x.closedDays?{"휴무일":x.closedDays}:{}},{source:"나들이 운영팀"});
    if(x.deletedAt)await c.execute("UPDATE content SET publication_status='suspended' WHERE content_id=?",[content]);
    await writePeriods(c,content,x);
    await own.save(c,id,x);
  },
};
