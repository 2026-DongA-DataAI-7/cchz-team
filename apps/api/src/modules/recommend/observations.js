// Only features present before an action enter its training sample.
// Absence of action stays unlabeled. No simulated users or cross-user identifiers.
import {AsyncLocalStorage} from "node:async_hooks";
import {db} from "../../infrastructure/db.js";
import {consented,CONSENT_VERSION} from "../activity/preferences.js";
const events=new Map();
// Bound memory by member count, row count and age. SQL rows are not affected.
const MEMBERS=2000, EVENTS=200, SAMPLES=60, OUTCOMES=20, REPEAT_VIEW=600000, KEEP=86400000;
// Who sent the current request and whether that browser holds personalization consent.
// {on, owner()} where owner() is read again on every call, so a withdrawn member is nobody.
export const personal=new AsyncLocalStorage();
function keep(map,owner,rows,limit){
  map.delete(owner);
  map.set(owner,rows.slice(-limit));
  if(map.size>MEMBERS)map.delete(map.keys().next().value);
}
const alive=rows=>rows.filter(r=>Date.now()-r.at<KEEP);
export const recentActivity=()=>[...events].flatMap(([owner,rows])=>alive(rows).map(r=>({owner,id:r.id,action:r.action,at:r.at})));
export const activityFor=owner=>events.get(owner)||[];
const history = new Map();
export function sweep(){
  for(const map of [events,history])for(const [owner,rows] of map){
    const left=alive(rows);
    if(!left.length)map.delete(owner);
    else if(left.length<rows.length)map.set(owner,left);
  }
}
setInterval(sweep,3600000).unref();
// Requests that may still write samples. Withdrawal or refusal marks them, so a late result is dropped.
// An entry lives only as long as its request.
const running = new Map();
export function begin(owner) {
  const run = { valid: true };
  if (!running.has(owner)) running.set(owner, new Set());
  running.get(owner).add(run);
  return run;
}
export function end(owner, run) {
  const runs = running.get(owner);
  runs?.delete(run);
  if (!runs?.size) running.delete(owner);
}
export function expose(owner, result, run) {
  if (run && !run.valid) return false;
  const now = Date.now();
  const byId = new Map(result.analysis.map((r) => [r.id, r]));
  const rank = new Map(result.baseline.map((id, i) => [id, i + 1]));
  const added = result.sections.flatMap((section) =>
    section.ids.map((id, i) => ({
      at: now,
      section: section.title,
      rank: i + 1,
      baselineRank: rank.get(id) || 0,
      features: byId.get(id),
      outcomes: [],
    })),
  );
  // Showing the same place again replaces its unused sample.
  const key = (r) => r.section + "\n" + r.features?.id,
    shown = new Set(added.map(key));
  const old = alive(history.get(owner) || []).filter((r) => r.outcomes.length || !shown.has(key(r)));
  keep(history, owner, [...old, ...added], SAMPLES);
  return true;
}
export async function outcome(owner, id, action) {
  const sender=personal.getStore();
  // A partner cancelling a booking is not the customer's activity, so sender and owner must match.
  if(!owner||!id||!sender?.on||sender.owner()!==owner)return;
  if(!db&&!consented(owner))return;
  const log=activityFor(owner);
  // Reloading or returning to the same page is not another visit.
  if(action==="view" && log.some(x=>x.id===id && x.action==="view" && Date.now()-x.at<REPEAT_VIEW))return;
  const entry={id,action,at:Date.now()};
  keep(events,owner,[...log,entry],EVENTS);
  if(db){
    // The member row is locked first, in the same order as a withdrawal.
    const saved=await db.execute(`INSERT INTO activity_event(member_id,content_id,event_type)
      SELECT m.member_id,c.content_id,? FROM \`member\` m JOIN content c ON c.service_id=?
      WHERE m.service_id=? AND m.account_status='active' AND m.interest_enabled=1 AND m.interest_version=${CONSENT_VERSION} FOR SHARE OF m`,[action,id,owner])
      .then(([r])=>r.affectedRows>0,()=>{console.warn("Activity write failed");return false;});
    if(!saved){
      if(events.has(owner))events.set(owner,activityFor(owner).filter(x=>x!==entry));
      return;
    }
  }
  const r = history.get(owner)?.findLast((r) => r.features.id === id);
  if (r && Date.now() - r.at < KEEP && r.outcomes.at(-1)?.action !== action) {
    r.outcomes.push({ action, at: Date.now() });
    if (r.outcomes.length > OUTCOMES) r.outcomes.shift();
  }
}
export const samples = (owner) => alive(history.get(owner) || []);
export function eraseSamples(owner){
  for(const run of running.get(owner)||[])run.valid=false;
  events.delete(owner);
  return history.delete(owner);
}
