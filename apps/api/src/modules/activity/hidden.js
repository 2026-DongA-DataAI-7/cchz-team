// "Not interested" places. This is the member's own choice, so it works without personalization consent.
import {db} from "../../infrastructure/db.js";
import {getPlace} from "../content/index.js";
import {fail} from "../identity/index.js";
const memory=new Map();
export async function hiddenPlaces(owner){
  if(!db)return [...(memory.get(owner)||[])];
  const [rows]=await db.execute(`SELECT c.service_id id FROM recommendation_feedback f
    JOIN content c USING(content_id) JOIN \`member\` m USING(member_id)
    WHERE m.service_id=? AND f.feedback_type='hide' ORDER BY f.updated_at,f.content_id`,[owner]);
  return rows.map(r=>r.id);
}
export async function hidePlaces(owner,ids){
  if(!Array.isArray(ids)||!ids.length||ids.length>500||ids.some(x=>typeof x!=="string"||x.length>100))
    fail("장소를 확인해 주세요.");
  if(!db){
    const set=memory.get(owner)||new Set();
    for(const id of ids)if(await getPlace(id)){set.delete(id);set.add(id);}
    memory.set(owner,set);
    return;
  }
  // The lock on the member row keeps this write out of a withdrawal already in progress.
  await db.execute(`INSERT INTO recommendation_feedback(member_id,content_id,feedback_type)
    SELECT m.member_id,c.content_id,'hide' FROM \`member\` m JOIN content c ON c.service_id IN (${ids.map(()=>"?").join()})
    WHERE m.service_id=? AND m.account_status='active' FOR SHARE OF m
    ON DUPLICATE KEY UPDATE feedback_type='hide',updated_at=CURRENT_TIMESTAMP(3)`,[...ids,owner]);
}
// Likes and dislikes share the table, so only rows of this type are removed.
export async function showPlace(owner,id){
  if(!db){memory.get(owner)?.delete(id);return;}
  await db.execute(`DELETE f FROM recommendation_feedback f JOIN \`member\` m USING(member_id) JOIN content c USING(content_id)
    WHERE m.service_id=? AND c.service_id=? AND f.feedback_type='hide'`,[owner,id]);
}
export async function showAll(owner){
  if(!db){memory.delete(owner);return;}
  await db.execute(`DELETE f FROM recommendation_feedback f JOIN \`member\` m USING(member_id)
    WHERE m.service_id=? AND f.feedback_type='hide'`,[owner]);
}
export const clearHidden=owner=>memory.delete(owner);
