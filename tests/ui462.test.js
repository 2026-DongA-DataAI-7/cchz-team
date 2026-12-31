import "./fixture-env.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {loadMaps} from '../scripts/local-env.js';
const context=vm.createContext({console});
vm.runInContext(readFileSync('apps/web/public/vendor/react.production.min.js','utf8'),context);
Object.assign(globalThis,{React:context.React,matchMedia:()=>({matches:false}),sessionStorage:{getItem:()=>null},localStorage:{getItem:()=>null}});
const {Banner,slides,destination}=await import('../apps/web/src/features/banner.js');
const {Planner}=await import('../apps/web/src/features/planner.js');

test('banner targets refer to actual categories and reject missing destinations',()=>{
 const out=[],props={go:c=>out.push(c)};
 slides.forEach(s=>destination(s.target,props)());
 assert.deepEqual(out,['숙소','액티비티','관광지']);
 for(const target of [null,{category:'없는 분류'},{placeId:'bad'},{region:'bad'}])assert.equal(destination(target,props),null);
 destination({region:'서울'},{items:[{region:'서울'}],regionSearch:r=>out.push(r)})();
 assert.equal(out.at(-1),'서울');
});
test('swipe, short drag and cancellation suppress the following click only',()=>{
 let clicks=0;
 const b=new Banner({go:()=>clicks++});
 b.setState=f=>Object.assign(b.state,f(b.state));
 const p=x=>({pointerId:1,clientX:x,clientY:10,button:0});
 const hit=()=>b.render().props.children[2].props.onClick({detail:1});
 b.start(p(100));b.end(p(15));hit();assert.equal(b.state.index,1);
 b.start(p(30));b.end(p(42));hit();assert.equal(clicks,0);
 b.start(p(30));b.end(p(30));hit();assert.equal(clicks,1);
});
test('migration reads only map keys, respects an existing .env',t=>{
 const folder=mkdtempSync(join(tmpdir(),'nadeuri-'));
 t.after(()=>rmSync(folder,{recursive:true,force:true}));
 const src=join(folder,'nadeuri-v4.5'),dst=join(folder,'current');
 mkdirSync(src);mkdirSync(dst);
 writeFileSync(join(src,'.env'),'DB_PASSWORD=ignored\nKAKAO_JS_KEY=test-only-public-value\nKAKAO_REST_KEY=test-only-private-value');
 const env={};loadMaps(dst,env);
 assert.deepEqual(env,{KAKAO_JS_KEY:'test-only-public-value',KAKAO_REST_KEY:'test-only-private-value'});
 assert.doesNotMatch(readFileSync(join(dst,'.env'),'utf8'),/DB_PASSWORD/);
 writeFileSync(join(dst,'.env'),'KAKAO_JS_KEY=local');
 const another={};loadMaps(dst,another);assert.deepEqual(another,{KAKAO_JS_KEY:'local'});
});
test('SDK loader assigns the actual public script URL without exposing REST in status',async t=>{
 const {createServer}=await import('../apps/api/src/server.js');
 process.env.KAKAO_JS_KEY='public-test';process.env.KAKAO_REST_KEY='private-test';
 const srv=createServer();await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
 t.after(()=>{srv.close();delete process.env.KAKAO_JS_KEY;delete process.env.KAKAO_REST_KEY;});
 const url='http://127.0.0.1:'+srv.address().port;
 const status=await(await fetch(url+'/api/status')).text();
 assert.doesNotMatch(status,/public-test|private-test/);
 const req=await fetch(url+'/maps-sdk.js',{method:'HEAD'});
 assert.equal(req.status,204);
 const src=new URL(req.headers.get('X-Map-Script'));
 assert.equal(src.hostname,'dapi.kakao.com');assert.equal(src.searchParams.get('appkey'),'public-test');
 assert.ok(!src.href.includes('private-test'));
 const original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=()=>Promise.resolve(req);
 globalThis.window={kakao:{maps:{load:ok=>ok()}}};
 globalThis.document={createElement:()=>({}),head:{appendChild:s=>{assert.equal(s.src,src.href);s.onload();}}};
 const {sdk}=await import('../apps/web/src/features/map.js');
 assert.equal(await sdk('/maps-sdk.js'),window.kakao.maps);
});
test('mode changes request new geometry and discard slow earlier results',async t=>{
 const items=[{id:'x',lat:36,lng:127},{id:'y',lat:36.1,lng:127.2}];
 const p=new Planner({items,favs:[]});p.alive=true;p.state.days=[['x','y']];
 p.setState=patch=>Object.assign(p.state,patch);
 const original=globalThis.fetch,calls=[];
 t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=(_,opts)=>new Promise(resolve=>calls.push({mode:JSON.parse(opts.body).mode,resolve}));
 for(const mode of ['walk','publictraffic','car','bicycle']){
   const old={...p.state};p.state.mode=mode;p.componentDidUpdate(p.props,old);
 }
 assert.deepEqual(calls.map(c=>c.mode),['walk','publictraffic','car','bicycle']);
 for(const c of calls.reverse())c.resolve(Response.json({mode:c.mode,seconds:42,meters:120,lines:[]}));
 await new Promise(ok=>setImmediate(ok));
 assert.equal(p.state.route.mode,'bicycle');assert.equal(p.state.routeBusy,false);
});
