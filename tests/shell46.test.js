import "./fixture-env.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('v4.6 application shell renders search without a tracking map, map drawer and reservation filter with React',async()=>{
 const ctx=vm.createContext({console});vm.runInContext(readFileSync('apps/web/public/vendor/react.production.min.js','utf8'),ctx);
 let tree;
 Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>tree=x},location:{hash:'',pathname:'/'},innerWidth:1440,document:{documentElement:{},getElementById:()=>({})},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null},window:globalThis});
 await import('../apps/web/src/app/main.js');
 const app=new tree.type({});
 const {catalogue,metadata}=await import('../apps/api/src/modules/content/index.js');
 const {search}=await import('../apps/api/src/modules/search/index.js');
 const {withPrice}=await import('../apps/api/src/modules/reservation/index.js');
 const items=(await catalogue()).map(withPrice);
 const results=await search({q:''});results.results=items;
 Object.assign(app.state,{page:'explore',items,results,meta:await metadata(),mini:items.find(p=>p.nextSlot).id});
 const nodes=[];
 function walk(x){
   if(Array.isArray(x))return x.forEach(walk);
   if(!x?.props)return;
   nodes.push(x);
   walk(x.props.children);
 }
 walk(app.render());
 assert.ok(!nodes.some(x=>x.props.className==='side46'||x.type?.name==='KakaoMap'));
 assert.ok(nodes.some(x=>x.props.className==='results391 withSuggestions'));
 assert.ok(nodes.find(x=>x.props.className==='mini46 panel'));
 app.state.bookable=true;nodes.length=0;walk(app.render());
 assert.ok(!nodes.some(x=>x.props.className==='side46'));
 assert.ok(nodes.some(x=>x.props.item?.nextSlot));
});

test('planner contains long days, leaves save and filters outside scroll, keeps map toggle accessible',async()=>{
 const {Planner}=await import('../apps/web/src/features/planner.js');
 const items=Array.from({length:22},(_,i)=>({id:'p'+i,region:'서울',name:'장소 '+i,group:'액티비티',category:'공방',tags:[]}));
 const p=new Planner({items,favs:[],mapKey:''});
 Object.assign(p.state,{region:'서울',length:'연박',nights:30,day:0,days:[items.slice(0,20).map(x=>x.id),...Array.from({length:30},()=>[])]});
 function nodes(x){
   if(Array.isArray(x))return x.flatMap(nodes);
   return x?.props?[x,...nodes(x.props.children)]:[];
 }
 const tree=nodes(p.render());
 const find=c=>tree.find(x=>x.props.className===c);
 const summary=find('planSummary');
 assert.ok(summary);
 assert.ok(nodes(summary).some(n=>n.type==='h2'&&n.props.children.includes('서울')));
 assert.ok(nodes(summary).some(n=>n.type==='small'&&n.props.children.join('')==='총 20곳 · 09:00'));
 assert.ok(!tree.some(n=>['예약은 별도로 확정해 주세요.','좌표가 없는 구간은 이동시간을 제외했어요.','이 브라우저에 저장했어요.'].includes(n.props.children)));
 const stops=nodes(find('timeline46')), places=nodes(find('candidate45-list'));
 assert.equal(stops.filter(x=>x.type==='article').length,20);
 assert.equal(places.filter(x=>x.type?.name==='MiniPlace').length,22);
 assert.ok(!places.includes(find('place-filter')));
 assert.equal(nodes(find('planDays46')).filter(x=>x.type==='option').length,31);
 const archive=tree.find(x=>x.type?.name==='SavedPlans');
 assert.ok(archive&&!stops.includes(archive));
 const actions=nodes(new archive.type(archive.props).render());
 assert.ok(actions.some(x=>x.props.children==='일정 저장'));
 assert.ok(actions.some(x=>x.type==='button'&&x.props.children.includes('불러오기')));
 assert.equal(tree.find(x=>x.type?.name==='KakaoMap').props.height,'100%');
 Object.assign(p.state,{day:1,mapOpen:false});
 const next=nodes(p.render());
 assert.ok(!next.some(x=>x.type==='article'||x.type?.name==='KakaoMap'));
 assert.ok(next.some(x=>x.props.children==='지도 펼치기'));
});
