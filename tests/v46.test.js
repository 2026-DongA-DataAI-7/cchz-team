import "./fixture-env.js";
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {directions} from '../apps/api/src/modules/location/index.js';
import {course} from '../apps/web/src/features/course.js';
import {withSlot} from '../apps/api/src/infrastructure/db.js';
import {snapshot} from '../apps/api/src/infrastructure/snapshot.js';
import {record} from './setup.js';
import {activityFor} from '../apps/api/src/modules/recommend/observations.js';
const points=[{lat:35,lng:127},{lat:35.05,lng:127.02}];
test('missing credentials and offline routes are safe for all modes',async()=>{
 for(const mode of ['car','walk','bicycle','publictraffic']){
  const r=await directions({points,mode},async()=>{throw Error()});
  assert.ok(r.fallback&&r.estimatedMinutes>0);assert.deepEqual(r.lines,[points]);
 }
});
test('OSRM profiles and transit share the same leg contract',async()=>{
 for(const mode of ['walk','bicycle','publictraffic']){
  const key={walk:'OSRM_WALK_URL',bicycle:'OSRM_BICYCLE_URL',publictraffic:'ODSAY_KEY'}[mode];
  process.env[key]='https://example.invalid';
  const r=await directions({points,mode},async u=>{
    if(mode==='publictraffic'){
      assert.equal(u.searchParams.get('SX'),'127');
      return Response.json({result:{path:[{info:{totalDistance:6000,totalTime:10}}]}});
    }
    assert.ok(u.pathname.includes(mode==='walk'?'/foot/':'/bike/'));
    return Response.json({routes:[{legs:[{distance:6000,duration:600,steps:[{geometry:{coordinates:points.map(p=>[p.lng,p.lat])}}]}]}]});
  });
  assert.equal(r.fallback,false);assert.equal(r.seconds,600);assert.equal(r.meters,6000);assert.deepEqual(r.lines,[points]);
  delete process.env[key];
 }
});
test('anchor takes precedence',()=>{
 const items=['관광지','음식','숙소','관광지','액티비티'].map((group,id)=>({group,id:String(id),...points[0]}));
 // v4.8.7: 하루 3곳 고정이 없어졌다. 기준 장소가 첫 방문지이고 숙소가 첫날의 끝인지, 빠진 후보가 없는지로 확인한다.
 const {days}=course({items,days:2,start:'2027-04-05',anchor:'3'});
 assert.equal(days[0][0],'3');assert.equal(days[0].at(-1),'2');assert.equal(new Set(days.flat()).size,5);
});
test('slot lock precedes write, rollback clears actor before release',async()=>{
 const q=[],pool={getConnection:async()=>({beginTransaction:()=>q.push('begin'),execute:s=>{q.push(s);return [[{}]]},rollback:()=>q.push('rollback'),query:s=>q.push(s),release:()=>q.push('release')})};
 await assert.rejects(withSlot('p',new Date(),'u',()=>{q.push('write');throw Error('conflict')},pool),/conflict/);
 assert.match(q[3],/FOR UPDATE/);assert.deepEqual(q.slice(-4),['write','rollback','SET @actor_id=NULL','release']);
});
test('schema constraints, dual visits and independent behavior events',async()=>{
 const sql=readFileSync('database/history/nadeuri_v4.6_schema.sql','utf8');
 assert.equal(sql.match(/CREATE TABLE/g).length,39);assert.match(sql,/day_no BETWEEN 1 AND 31/);assert.match(sql,/nights BETWEEN 1 AND 30/);assert.equal(sql.match(/CREATE TRIGGER audit_/g).length,2);
 assert.equal(snapshot().items.filter(p=>p.walkIn&&p.reservationVisit).length,8);
 const actions=['click','view','favorite','plan_add','confirmed'];for(const action of actions)await record('test','p',action);
 assert.deepEqual(activityFor('test').map(x=>x.action),actions);
});
test('HTTP status, SSE, bad host and hallucination fallback',async()=>{
 const {handler}=await import('../apps/api/src/server.js');
 const {createServer,request}=await import('node:http');
 const server=createServer(handler);await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const base='http://127.0.0.1:'+server.address().port;
 const real=globalThis.fetch;
 try{
  const status=await new Promise((resolve,reject)=>request(base+'/api/status',{headers:{host:'[broken'}},r=>{r.resume();resolve(r.statusCode)}).on('error',reject).end());
  assert.equal(status,400);
  const items=await (await real(base+'/api/catalogue')).json();
  assert.ok(items.some(x=>x.nextSlot?.remaining>0));assert.ok(!items.some(x=>!x.demo&&x.nextSlot));
  globalThis.fetch=async()=>new Response(['fake-','place-999'].map(content=>JSON.stringify({message:{content}})).join('\n'));
  const reply=await real(base+'/api/assistant',{method:'POST',headers:{'content-type':'application/json',accept:'text/event-stream'},body:JSON.stringify({q:'전통주'})});
  assert.match(reply.headers.get('content-type'),/event-stream/);
  const result=await reply.text();
  assert.match(result,/data: .*resources/);assert.match(result,/fallback/);assert.doesNotMatch(result,/fake-place/);
 }finally{globalThis.fetch=real;server.close();}
});
test('admin price changes record actor, prior and new value only on change',async()=>{
 const {audit}=await import('../apps/api/src/modules/identity/index.js');
 const {revise}=await import('../apps/api/src/modules/content/quality.js');
 const {priceOverride,offerFor}=await import('../apps/api/src/modules/reservation/index.js');
 const p={id:'demo-audit',category:'전통주',demo:true,name:'가격 검증',address:'서울',description:'검증',operation:'정상 영업',displayPrice:100};
 const actor={id:'actor',loginId:'reviewer'};
 await revise(actor,p,{...p,displayPrice:0,reason:'검증'});
 const old=offerFor(p).unitPrice;
 priceOverride(p,old+1,actor);
 priceOverride(p,old+1,actor);
 assert.deepEqual(audit.filter(x=>x.action==='가격 변경').map(x=>[x.actor_id,x.target_type,x.before_price,x.after_price]),[['actor','booking_offer',old,old+1],['actor','content_detail',100,0]]);
});
test('static checks and locale key equality',()=>{
 const langs=['ko','en','ja'].map(l=>Object.keys(JSON.parse(readFileSync('apps/web/src/locales/'+l+'.json','utf8'))).sort());
 assert.deepEqual(langs[0],langs[1]);assert.deepEqual(langs[0],langs[2]);
});
