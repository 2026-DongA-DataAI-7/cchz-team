import "./fixture-env.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {account} from './setup.js';
const here = import.meta.url;
const url = p => new URL(p,here).href;
const context=vm.createContext({console});
vm.runInContext(readFileSync(new URL('../apps/web/public/vendor/react.production.min.js',here),'utf8'),context);
globalThis.React=context.React;
const {h}=await import('../apps/web/src/shared/ui.js');
const code=readFileSync(new URL('../apps/admin/contentreview.js',here),'utf8').replace(/"\/src\/([^"\n]+)"/g,(_,path)=>JSON.stringify(url('../apps/web/src/'+path)));
const {ContentReview}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {Events}=await import('../apps/web/src/features/events.js');
const {Tickets}=await import('../apps/web/src/features/help.js');
function walk(n,pred,out=[]){if(Array.isArray(n)){n.forEach(x=>walk(x,pred,out));return out;}if(!n?.props)return out;if(pred(n))out.push(n);walk(n.props.children,pred,out);return out;}
function state(c){c.setState=function(p,cb){this.state={...this.state,...(typeof p==='function'?p(this.state):p)};cb?.()};return c;}
test('moderation list renders one thumbnail per listing; detail keeps all photos, data and existing approval action',()=>{
  globalThis.window={scrollTo(){}};
  const x={id:'place-1',owner:'owner-1',name:'공방',category:'공방',address:'경주',state:'검토 중',cover:'one',photos:['one','two','three'],description:'full description',products:[{type:'체험',title:'물레',price:35000,duration:60}],tags:['도자기']};
  const office={table:(rows,cols)=>h('table',null,...rows.map(r=>h('tr',null,...Object.values(cols).map(v=>h('td',null,typeof v==='function'?v(r):r[v])))))};
  const c=state(new ContentReview({rows:[x],members:[{id:x.owner,company:'사업자'}],office}));
  let tree=c.render();assert.equal(walk(tree,n=>n.type==='img').length,1);
  assert.equal(walk(tree,n=>n.props.className==='reviewDecision43').length,0);
  c.state.query='not found';assert.equal(walk(c.render(),n=>n.type==='img').length,0);c.state.query='사업자';assert.equal(walk(c.render(),n=>n.type==='img').length,1);
  c.open(x);tree=c.render();assert.equal(walk(tree,n=>n.props.className==='reviewThumbnail43').length,3);
  const next=walk(tree,n=>n.props['aria-label']==='다음 이미지')[0];next.props.onClick();assert.equal(c.state.index,1);
  assert.equal(walk(c.render(),n=>n.props.className==='reviewMainImage43')[0].props.children.props.src,'two');
  assert.equal(walk(tree,n=>n.props.className==='reviewDecision43').length,1);
  c.props.rows=[{...x,state:'게시 승인'}];assert.equal(walk(c.render(),n=>n.props.className==='reviewDecision43').length,0);
  c.close();assert.equal(c.state.owner,null);delete globalThis.window;
});
test('member alerts contain no inquiry form; inquiry screen has no Events; reply click marks read and routes to ticket',async()=>{
  globalThis.sessionStorage={getItem:()=>null};globalThis.window={dispatchEvent(){}};
  const original=globalThis.fetch;let target,requests=[];
  const item={id:'n1',type:'reply',at:'2026-12-15T08:00:00Z',text:'문의 답변',target:{page:'ticket',id:'t1'}};
  globalThis.fetch=async(path,opts)=>{requests.push([path,opts.method]);return {ok:true,json:async()=>({notifications:[{...item,readAt:'now'}]})}};
  try{const e=state(new Events({openTicket:id=>target=id}));e.state.items=[item];assert.equal(walk(e.render(),n=>n.type==='form').length,0);assert.equal(walk(new Tickets({ticketId:'t1'}).render(),n=>n.type===Events).length,0);await e.mark(item,true);assert.equal(target,'t1');assert.deepEqual(requests,[['/api/notifications/read','POST'],['/api/notifications','GET']]);}finally{globalThis.fetch=original;delete globalThis.sessionStorage;delete globalThis.window;}
});
test('new admin module is served only to an authorized admin',async()=>{
  const {createServer}=await import('../apps/api/src/server.js');const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
  try{const no=await fetch(base+'/admin/contentreview.js');assert.ok(!no.ok);const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(account)});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const yes=await fetch(base+'/admin/contentreview.js',{headers:{cookie}});assert.equal(yes.status,200);assert.match(await yes.text(),/class ContentReview/);}finally{await new Promise(r=>server.close(r));}
});
