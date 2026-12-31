import "./fixture-env.js";
import { signupBody, account, verifyBody } from './setup.js';
import { dirname,join } from 'node:path';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.TAG_STORE_PATH=join(dirname(process.env.ADMIN_CREDENTIAL_FILE),'tags44.json');
process.env.DATA_MODE='demo';delete process.env.NTS_SERVICE_KEY;
const {createServer}=await import('../apps/api/src/server.js');
const T=await import('../apps/api/src/modules/tags/index.js');
const {getPlace}=await import('../apps/api/src/modules/content/index.js');
const {feed}=await import('../apps/api/src/modules/recommend/feed.js');
const {offerFor}=await import('../apps/api/src/modules/reservation/index.js');
const pic=n=>'data:image/jpeg;base64,'+readFileSync(new URL('../apps/web/public/assets/brew'+n+'.jpg',import.meta.url)).toString('base64');
const [red,blue,green]=[0,1,2].map(pic);
let server,base,admin,partner,other,member,place,otherPlace,tagId;
async function call(path,b,cookie='',expected=200){const r=await fetch(base+'/api/'+path,{method:b===undefined?'GET':'POST',headers:{cookie,'Content-Type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});const j=await r.json();assert.equal(r.status,expected,path+' '+(j.error||''));return {j,c:r.headers.get('set-cookie')?.split(';')[0]};}
async function signup(id,num){const u={id,password:'AuditPass123',email:id+'@example.test',nickname:id,terms:true,privacy:true,...(num?{kind:'partner',company:id,representative:'검증',opened:'2022-12-15',sector:'공방',address:'경주',number:num}:{})};const r=(await call('register',await signupBody(base+"/api/",u),'',201)).j;await call('verify',verifyBody(r,u.password));if(num)await call('admin/decision',{id:r.request,action:'approve'},admin);return call('login',u);}
const entry=(tags=['검증44태그'],b={})=>({category:'공방',name:'검증 공방',address:'경상북도 경주시',region:'경주',description:'도자기 공예',tags,cover:red,photos:[red,blue],products:[{type:'체험',title:'물레',price:30000,duration:60,image:red},{type:'상품',title:'잔',price:10000,image:green}],info:{소재:'흙',휴무일:'월요일'},submit:true,...b});
const change=(b,status=200)=>call('admin/tags',{revision:T.tagRevision(),...b},admin,status);
const saved=async who=>(await call('partner/overview',undefined,who.c)).j.entry;
// 화면처럼 읽은 내용의 번호를 함께 보낸다.
const submit=async(who,b,status)=>call('partner/entry',{...b,revision:(await saved(who))?.revision},who.c,status);
const approve=async who=>call('admin/publish',{owner:who.j.id,review:(await saved(who)).reviewId,approve:true},admin);
const overview=async id=>(await call('admin/overview',undefined,admin)).j.managed.find(x=>x.id===id);
const detail=async id=>(await call('places/'+id)).j.place;
const act=(action,mediaId,reason='검증',status=200,id=place,c=admin)=>call('admin/media',{id,action,mediaId,reason},c,status);
const present=(p,src)=>[p.cover,...(p.photos||[]),...(p.gallery||[]),...(p.products||[]).map(x=>x.image)].includes(src);
test.before(async()=>{server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;admin=(await call('login',account)).c;partner=await signup('shop44','1234567890');other=await signup('other44','0234567890');member=await signup('member44');tagId=(await change({action:'save',name:'검증44태그',groups:[2],aliases:['검증44별칭']})).j.tags.at(-1).id;place=(await submit(partner,entry())).j.id;await approve(partner);otherPlace=(await submit(other,entry(['도자기']))).j.id;await approve(other);});
test.after(async()=>{if(server)await new Promise(r=>server.close(r));});
test('reserved names and aliases: conflict rejects atomically, existing search stays intact',async()=>{
  for(const n of ['도예','경주','경상북도','경북','Pottery','陶芸','Gyeongju','술','숙박','나전',' #도예 ']){const rev=T.tagRevision();await change({action:'save',name:n,groups:[2]},409);assert.equal(T.tagRevision(),rev);}
  await change({action:'save',name:'검증충돌44',groups:[2],aliases:['도예']},409);
  await change({action:'save',name:'검증충돌44',groups:[2],translations:{en:'Pottery'}},409);
  const pottery=T.knownTag('도자기');await change({action:'save',id:pottery.id,name:pottery.name,groups:pottery.groups,aliases:[...pottery.aliases,'도예'],translations:{...pottery.translations,en:'Pottery'}});
  assert.equal(T.knownTag('도예').id,pottery.id);
  assert.ok((await call('search',{q:'도예'})).j.results.length);
  assert.ok((await call('search',{q:'경주 도자기'})).j.results.every(p=>p.regionKeys.includes('경주')));
});
test('disabled tags survive resave and stale revisions reject without draft mutation',async()=>{
  const oldRev=T.tagRevision();await change({action:'toggle',id:tagId,active:false});
  await submit(partner,entry(['도자기'],{tagRevision:oldRev}),409);
  await submit(partner,entry(['도자기','없는태그44']),409);
  assert.equal((await call('partner/overview',undefined,partner.c)).j.entry.state,'게시 승인');
  await submit(other,entry(['검증44태그']),409);
  await submit(partner,entry(['도자기'],{hours:'10:00~17:00',tagRevision:T.tagRevision()}));
  assert.ok(!(await detail(place)).tags.includes('검증44태그'));
  await change({action:'toggle',id:tagId,active:true});assert.ok((await detail(place)).tags.includes('검증44태그'));
  assert.ok((await call('search',{tags:['검증44별칭'],manual:true})).j.results.some(p=>p.id===place));
  assert.ok((await feed({tagIds:[tagId]})).sections.some(s=>s.ids.includes(place)));
  await submit(partner,entry(['도자기']));assert.ok(!(await detail(place)).tags.includes('검증44태그'));
  await submit(partner,entry(['검증44태그']));
});
test('admin media: scoped hide across duplicate uses, restore, representative, stale and unauthorized requests',async()=>{
  const a=await overview(place);assert.equal(a.media.length,3);const r=a.media.find(x=>x.src===red),b=a.media.find(x=>x.src===blue);assert.equal(r.labels.length,3);
  await call('partner/settings',{type:'person',capacity:3,unitPrice:9000,minMinutes:40,maxMinutes:50,prepMinutes:10,start:'09:00',end:'18:00',times:['10:00','13:00']},partner.c);
  const dt=new Date(Date.now()+3*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
  const hold=(await call('booking/hold',{date:dt,time:'10:00',quantity:1,placeId:place,accept:true,requestId:'audit44-reservation'},member.c,201)).j;
  const booking=(await call('booking/pay',{id:hold.id},member.c)).j;
  const before=offerFor(await getPlace(place));assert.equal(before.unitPrice,9000);
  const availability=async()=> (await call('booking/availability?id='+place+'&date='+dt)).j.slots;
  const beforeSlots=await availability();assert.equal(beforeSlots.find(x=>x.time==='10:00').remaining,2);
  await act('hide',r.id,'검증',403,place,member.c);await act('hide',r.id,'검증',403,place,partner.c);await act('hide',r.id,'검증',403,place,'');
  await act('hide','unknown','검증',409);await act('hide',r.id,'',400);
  await act('hide',r.id);assert.ok(!(present(await detail(place),red)));assert.ok(present(await detail(otherPlace),red));
  assert.ok((await overview(place)).media.find(x=>x.id===r.id).hidden);assert.ok(!(await detail(place)).media);
  const result=(await call('search',{tags:['검증44태그'],manual:true})).j.results.find(x=>x.id===place);assert.ok(result&&!present(result,red));
  const cat=(await call('catalogue')).j.find(x=>x.id===place);assert.ok(cat&&!present(cat,red));
  await act('representative',r.id,'검증',409);await act('representative',b.id);assert.equal((await detail(place)).cover,blue);
  await submit(partner,entry(['검증44태그'],{description:'수정 설명'}));assert.ok(!present(await detail(place),red));assert.equal((await detail(place)).cover,blue);
  assert.deepEqual(offerFor(await getPlace(place)),before);
  assert.deepEqual(await availability(),beforeSlots);
  assert.equal((await call('transactions',undefined,member.c)).j.find(x=>x.id===booking.id).status,'confirmed');
  assert.ok((await call('notifications',undefined,partner.c)).j.notifications.some(x=>x.type==='booking'||x.text.includes('예약')));
  await act('restore',r.id);assert.ok(present(await detail(place),red));await act('resetRepresentative');assert.equal((await detail(place)).cover,red);
  assert.ok((await call('admin/overview',undefined,admin)).j.audit.some(x=>x.target.includes(place)&&x.action.includes('사진 hide')));
});
test('reference and gallery fallback images cannot reappear in public projection or AI card',async()=>{
  const id='demo-g2',a=await overview(id),svg=a.media.find(x=>x.src.endsWith('pottery.svg'));assert.ok(svg);
  await act('hide',svg.id,'검증',200,id);const p=await detail(id);assert.equal(p.hideCraftArt,true);assert.ok(!present(p,svg.src));
  for(const m of (await overview(id)).media.filter(x=>!x.hidden))await act('hide',m.id,'검증',200,id);
  const empty=await detail(id);assert.ok(!empty.cover&&!empty.image&&!empty.gallery?.length);assert.equal(empty.hideCraftArt,true);
  const {answer}=await import('../apps/api/src/modules/assistant/index.js');const signal=new AbortController();let resources;
  await answer('경주 흙과 물레 공방에 대해 알려줘',signal.signal,x=>{if(x.type==='resources'){resources=x.items;signal.abort();}},'ko',{placeId:id});
  const item=resources?.find(x=>x.id===id);assert.ok(item,'AI resource missing');assert.equal(item.hideCraftArt,true);assert.ok(!item.cover&&!item.image);
  await act('restore',svg.id,'검증',200,id);assert.ok(!(await detail(id)).hideCraftArt);
});
test('descriptive details edit is isolated, validated, and keeps unrelated partner updates',async()=>{
  const edit=(info,c=admin,status=200)=>call('admin/quality-info',{id:place,info,reason:'정정'},c,status);
  await edit({소재:'백토'},partner.c,403);await edit({소재:12},admin,400);await edit({price:'0'},admin,400);
  await edit({소재:'백토'});assert.equal((await detail(place)).info.소재,'백토');assert.equal((await detail(place)).info.휴무일,'월요일');
  await submit(partner,entry(['검증44태그'],{info:{소재:'흙',휴무일:'화요일',제작기법:'물레'}}));
  let p=await detail(place);assert.deepEqual(p.info,{소재:'백토',휴무일:'화요일',제작기법:'물레'});assert.equal(p.products[0].price,30000);
  await edit({소재:''});assert.ok(!(await detail(place)).info.소재);
});
test('React admin quality UI uses scoped panes, media requests and preview; hidden craft fallback stays hidden',async()=>{
  const context=vm.createContext({console});vm.runInContext(readFileSync(new URL('../apps/web/public/vendor/react.production.min.js',import.meta.url),'utf8'),context);globalThis.React=context.React;
  const {h,photo}=await import('../apps/web/src/shared/ui.js');
  const code=readFileSync(new URL('../apps/admin/quality.js',import.meta.url),'utf8').replace(/"\/src\/([^"\n]+)"/g,(_,path)=>JSON.stringify(new URL('../apps/web/src/'+path,import.meta.url).href));
  const {Quality}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const p=await overview(place);const calls=[];const q=new Quality({rows:[p],audit:[],office:{save:async(...args)=>{calls.push(args);return true},table:(rows,cols)=>h('table',null,...rows.map(r=>h('tr',null,...Object.values(cols).map(v=>h('td',null,typeof v==='function'?v(r):r[v]))))),logs:()=>null,go:()=>{}}});
  q.setState=function(b,cb){this.state={...this.state,...b};cb?.()};
  const walk=(n,fn,out=[])=>{if(Array.isArray(n))n.forEach(x=>walk(x,fn,out));else if(n?.props){if(fn(n))out.push(n);walk(n.props.children,fn,out)}return out;};
  const button=(tree,label)=>walk(tree,n=>n.type==='button'&&n.props.children===label)[0];
  button(q.render(),'수정').props.onClick();assert.equal(walk(q.render(),n=>n.type==='img').length,0);
  button(q.render(),'사진 관리').props.onClick();assert.equal(walk(q.render(),n=>n.type==='img').length,p.media.length);
  const hide=button(q.render(),'공개 중지');await hide.props.onClick();assert.equal(calls.length,0);q.setState({mediaReason:'검증'});await button(q.render(),'공개 중지').props.onClick();assert.equal(calls[0][0],'admin/media');assert.equal(calls[0][1].action,'hide');
  walk(q.render(),n=>n.props['aria-label']==='사진 확대')[0].props.onClick();assert.ok(walk(q.render(),n=>n.props.role==='dialog').length);
  button(q.render(),'다음').props.onClick();assert.ok(q.state.preview);
  assert.equal(walk(photo({id:'demo-g2',hideCraftArt:true,group:'액티비티'}),n=>n.type==='img').length,0);
  delete globalThis.React;
});

test('partner entry editor retains unavailable selections and sends current revision after disable/restore',async()=>{
  const context=vm.createContext({console});vm.runInContext(readFileSync(new URL('../apps/web/public/vendor/react.production.min.js',import.meta.url),'utf8'),context);globalThis.React=context.React;
  const code=readFileSync(new URL('../apps/partner/entry.js',import.meta.url),'utf8').replace(/"\/src\/([^"\n]+)"/g,(_,path)=>JSON.stringify(new URL('../apps/web/src/'+path,import.meta.url).href));
  const {Entry}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const tag={id:tagId,name:'검증44태그',aliases:[]}, pottery={id:1,name:'도자기',aliases:[]};const requests=[];
  const props={entry:{...entry(['검증44태그','도자기']),state:'게시 승인'},tags:[tag,pottery],tagRevision:1,save:b=>requests.push(b)};
  const c=new Entry(props);c.setState=function(b){this.state={...this.state,...b}};
  c.props={...props,tags:[pottery],tagRevision:2};c.componentDidUpdate(props);assert.ok(c.state.tags.includes(tag.name));
  const prev=c.props;c.props={...props,tags:[{...tag,name:'새 태그',aliases:[tag.name]},pottery],tagRevision:3};c.componentDidUpdate(prev);assert.ok(c.state.tags.includes('새 태그'));
  function find(n,label){if(Array.isArray(n)){for(const x of n){const r=find(x,label);if(r)return r;}}else if(n?.props){if(n.type==='button'&&n.props.children===label)return n;return find(n.props.children,label);}}
  find(c.render(),'임시 저장').props.onClick();assert.equal(requests[0].tagRevision,3);assert.ok(requests[0].tags.includes('새 태그'));
  delete globalThis.React;
});
