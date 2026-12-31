import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import vm from "node:vm";
import {account,verifyBody} from "./setup.js";
import {timeline} from "../apps/web/src/features/timeline.js";
import {course} from "../apps/web/src/features/course.js";
import {storedPlan} from "../apps/web/src/features/planModel.js";
process.env.DEMO_ACCOUNTS="1";
delete process.env.OCTOMO_API_KEY;
const {normalizePhone,windowMinutes,octomo,beginPhone,fingerprint}=await import("../apps/api/src/modules/identity/phone.js");
const {createServer}=await import("../apps/api/src/server.js");
const {review,visible,summary}=await import("../apps/api/src/modules/reviews/index.js");
const {published}=await import("../apps/api/src/modules/partners/listings.js");
const raw="01012349876",long="친절한 설명 덕분에 도자기를 잘 만들었습니다.";
test("OCTOMO exact wire contract, international forms, clamps and failure isolation",async()=>{
 for(const n of ["+82 10-1234-9876","82-010-1234-9876",raw])assert.equal(normalizePhone(n),raw);
 for(const bad of [null,1012349876,"01112345678","010-1234","0101234567a"])assert.throws(()=>normalizePhone(bad));
 assert.deepEqual([undefined,0,"61","1","6.1"].map(windowMinutes),[5,5,60,1,5]);
 assert.notEqual(fingerprint("ci",raw),fingerprint("mobile",raw));
 const data={mobileNum:raw,text:"NAD-test",withinMinutes:5};
 for(const exists of [true,false])assert.equal(await octomo(data,"secret",async(url,o)=>{
  assert.equal(url,"https://api.octoverse.kr/octomo/v1/public/message/exists");
  assert.equal(o.headers.Authorization,"Octomo secret");assert.equal(o.method,"POST");
  assert.deepEqual(JSON.parse(o.body),data);assert.ok(o.signal);
  return Response.json({exists},{status:201});
 }),exists);
 for(const status of [401,403,429,500,200,0])await assert.rejects(octomo(data,"secret",async()=>{
  if(!status)throw Error(raw+" secret");
  return Response.json({exists:"false",message:raw+" secret"},{status});
 }),e=>e.status===(status===429?429:503)&&!e.message.includes(raw)&&!e.message.includes("secret"));
 assert.throws(()=>beginPhone(raw,null,false),{status:503});
 process.env.PHONE_AUTH_PROVIDER="pass";
 try{assert.throws(()=>beginPhone(raw,null,true),{status:503});}finally{delete process.env.PHONE_AUTH_PROVIDER;}
});
test("HTTP registration proofs are single use and rechecked at commit, even for cross-role races",async t=>{
 const server=createServer();await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(()=>server.close());
 const req=async(path,body,status=200,cookie="")=>{
  const r=await fetch("http://127.0.0.1:"+server.address().port+"/api/"+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json",cookie},body:body?JSON.stringify(body):undefined});
  const j=await r.json();assert.equal(r.status,status,path+" "+j.error);
  assert.doesNotMatch(JSON.stringify(j),/01012349876|phoneHash|OCTOMO_API_KEY/);
  return {j,c:r.headers.get("set-cookie")?.split(";")[0]};
 };
 const proof=async(status=200)=>{
  const {j:{challenge,demo}}=await req("phone/start",{mobileNum:raw});assert.equal(demo,true);
  const b={challenge,mobileNum:"+82-10-1234-9876"};
  const r=await req("phone/check",b,status);
  await req("phone/check",b,403);return r.j.proof;
 };
 const a={id:"phone47",nickname:"phone",email:"demo47@example.test",terms:true,privacy:true,password:"ExamplePass47"};
 await req("register",{...a,phoneVerified:true},403);
 const first=await proof(),second=await proof();
 const {j}=await req("register",{...a,phoneProof:first},201);
 await req("verify",verifyBody(j,a.password));
 const other={...a,id:"shop47",email:"shop47@example.test",kind:"partner",representative:"shop",company:"shop",sector:"공방",address:"서울",number:"1111111111",opened:"2020-01-01"};
 await req("register",{...other,phoneProof:first},403);
 await req("register",{...other,phoneProof:second},409);
 await proof(409);
 const login=await req("login",a);
 assert.ok(login.j.phoneVerified&&login.j.phoneVerifiedAt);assert.equal(login.j.phoneMasked,"010-****-9876");
 const {c}=await req("login",account);
 const dashboard=(await req("admin/overview",null,200,c)).j;
 assert.ok(dashboard.members.some(x=>x.loginId===a.id&&x.phoneProvider==="demo"));
 await req("phone/start",{account:true,mobileNum:raw},401);
 const change={account:true,mobileNum:"01056781234"};
 const challenge=(await req("phone/start",change,200,login.c)).j.challenge;
 await req("phone/check",{...change,challenge,account:false},403);
 assert.equal((await req("phone/check",{...change,challenge},200,login.c)).j.phoneMasked,"010-****-1234");
 if(existsSync("tests/fixtures/demo/test-accounts.json")) for(const id of ["test","testshop"]){
   const partner=id==="testshop",l=await req("login",{id,password:"test"+"123456789",area:partner?"partner":"web"});
   assert.equal(l.j.role,partner?"partner":"member");assert.equal(l.j.phoneProvider,"demo");
   if(partner)await req("partner/overview",null,200,l.c);
 }
 const image="data:image/jpeg;base64,"+readFileSync("apps/web/public/assets/brew0.jpg").toString("base64");
 const data={title:"공방",placeId:"demo-g2",order:0,active:true,image};
 await req("admin/banners",data,403,login.c);
 await req("admin/banners",{...data,placeId:"unknown"},400,c);
 await req("admin/banners",{...data,image:"https://invalid"},400,c);
 const {j:{id}}=await req("admin/banners",{...data,program:true},200,c);
 assert.equal((await req("banners")).j[0].target.type,"program");
 assert.equal((await req("banners")).j[0].id,id);
 await req("admin/banners",{...data,id,active:false},200,c);
 assert.ok(!(await req("banners")).j.some(x=>x.id===id));
 const place=(await req("catalogue")).j.find(p=>p.id==="demo-g2");
 published.set("fake",{...place,id:"local-banner"});
 await req("admin/banners",{...data,id,placeId:"local-banner"},200,c);
 await req("admin/banners",{...data,id,placeId:"local-banner",experience:"없는 체험"},400,c);
 published.get("fake").products=[{type:"체험",title:"물레"}];
 await req("admin/banners",{...data,id,placeId:"local-banner",experience:"물레"},200,c);
 assert.equal((await req("banners")).j[0].target.experience,"물레");
 published.get("fake").products=[];
 assert.ok(!(await req("banners")).j.some(x=>x.id===id));
 await req("admin/banners",{...data,id,placeId:"local-banner"},200,c);
 published.delete("fake");
 assert.ok(!(await req("banners")).j.some(x=>x.id===id));
 assert.equal((await req("admin/banners",null,200,c)).j.find(x=>x.id===id).valid,false);
});
test("review gate for edits, verified priority, photo priority and honest summary",()=>{
 const u={id:"r47",role:"member",phoneVerified:true},p={id:"p47"},b={action:"save",score:4,text:long,verified:true};
 const save=(x,extra={},records=[])=>review(x,{...b,...extra},p,records);
 assert.throws(()=>save({...u,phoneVerified:1}),{status:403});
 assert.throws(()=>save(u,{text:"   너무 짧음   "}),/15/);
 save(u);const [r]=visible(p.id,u);assert.equal(r.verified,false);
 assert.throws(()=>save({...u,phoneVerified:false},{id:r.id}),{status:403});
 const record={id:"tx",placeId:p.id,status:"confirmed",kind:"order"};
 assert.throws(()=>save(u,{recordId:"tx"},[record]),{status:403});
 save(u,{recordId:"tx"},[{...record,status:"completed"}]);
 save({...u,id:"photo"},{image:"data:image/jpeg;base64,"+readFileSync("apps/web/public/assets/brew1.jpg").toString("base64")});
 const rows=visible(p.id,u);
 assert.equal(rows[0].kind,"구매 인증");assert.ok(rows[0].phoneVerified);
 assert.equal(rows[1].images.length,1);assert.equal(summary(p.id).verifiedCount,1);
});
test("travel legs, fallback, confirmed times, midnight, missing coordinates and duration overrides",()=>{
 const points=["a","b","c"].map((id,i)=>({id,lat:35,lng:127+i*.01,group:"음식"}));
 points[0].products=[{type:"체험",duration:45}];
 const s={departure:"08:30",mode:"walk",route:{legs:[{seconds:601},{seconds:120}]},date:"d",records:[{placeId:"c",date:"d",status:"confirmed",time:"10:00"}]};
 const rows=timeline(points,s);assert.deepEqual(rows.map(x=>x.time),["08:30","09:41","10:00"]);assert.ok(rows[2].conflict);
 assert.equal(timeline(points,{...s,stopSettings:{a:{time:"11:30",minutes:20}}})[1].time,"12:01");
 assert.equal(timeline([{id:"origin"},...points],s)[0].time,"08:41");
 assert.ok(timeline(points,{...s,route:null})[1].travel>0);
 const missing=[points[0],{id:"z"}];
 assert.equal(timeline(missing,{...s,route:null})[1].travel,null);
 assert.equal(timeline(missing,{...s,route:null,stopSettings:{z:{from:"a",travelMode:"walk",travel:33}}})[1].time,"10:03");
 assert.equal(timeline(points,{...s,departure:"23:50"})[1].offset,1);
 assert.equal(storedPlan(s).departure,"08:30");
});
test("multi-day anchors and category diversity never allow a second stay",()=>{
 const items=["숙소","숙소","관광지","음식","액티비티","관광지","음식","음식"].map((group,id)=>({group,id:String(id),lat:35,lng:127}));
 for(const anchor of ["0","2"]){
  // v4.8.7: 하루 3곳 고정이 없어졌고, 숙소는 하루의 끝에 오며 연박이면 같은 곳을 반복한다.
  const {days}=course({items,days:3,start:"2027-04-05",anchor});
  assert.equal(anchor==="0"?days[0].at(-1):days[0][0],anchor);
  assert.equal(new Set(days.flat().filter(i=>items[i].group==="숙소")).size,1);
  assert.ok(new Set(days[0].map(i=>items[i].group)).size>=3);
 }
});

const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
let root,backs=0;
const storage=new Map();
Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>root=x},location:{hash:"",pathname:"/",search:""},
 innerWidth:1440,document:{documentElement:{},getElementById:()=>({}),querySelector:()=>null},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
 sessionStorage:{getItem:()=>null},window:globalThis,scrollTo:()=>{},scrollY:10,
 history:{replaceState(s){this.state=s;},pushState(s){this.state=s;},back(){backs++;}}});
function mount(component){
 component.setState=(patch,cb)=>{Object.assign(component.state,typeof patch==="function"?patch(component.state):patch);cb?.();};
 return component;
}
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
test("React guest and member settings return only after successful save, nearby taste and multiple provinces",async()=>{
 await import("../apps/web/src/app/main.js");
 const {Preferences}=await import("../apps/web/src/features/account.js");
 const {nearbyTaste}=await import("../apps/web/src/features/nearby.js");
 const {addPlace}=await import("../apps/web/src/features/planner.js");
 const app=mount(new root.type({}));app.state.page="taste";
 app.go("preferences");
 const pref=mount(new Preferences({guest:true,registry:{tags:[{name:"도자기",aliases:[]}]},saved:v=>app.savePreferences(v),consent:on=>app.setConsent(on)}));
 Object.assign(pref.state,{tags:["도자기"],enabled:true});
 const write=localStorage.setItem;localStorage.setItem=()=>{throw Error("full");};
 await pref.save();assert.equal(backs,0);assert.ok(pref.state.error);
 localStorage.setItem=write;await pref.save();assert.equal(backs,1);
 app.savePreferences(app.state.prefs);assert.equal(backs,1);
 app.prefReturn={tab:"reviews",y:12};app.savePreferences(app.state.prefs);assert.equal(app.state.accountTab,"reviews");
 const a={id:"a",lat:35,lng:127,tags:["음식"],region:"서울"},b={id:"b",lat:35.01,lng:127,tags:["도자기"],region:"부산"};
 assert.equal(nearbyTaste([a,b],a,10,app.state.prefs,[])[0].p.id,"b");
 assert.equal(nearbyTaste([a,b],a,10,{...app.state.prefs,enabled:false},["b"])[0].p.id,"a");
 await addPlace(a);await addPlace(b);
 const plan=JSON.parse(storage.get("nadeuri-v1:journey-guest"));assert.equal(plan.region,"전체");assert.deepEqual(plan.days,[["a","b"]]);
});
test("React signup and review gates, detail order and feedback snippet",async()=>{
 const {Join}=await import("../apps/web/src/features/join.js");
 const {Reviews}=await import("../apps/web/src/features/reviews.js");
 const {Place}=await import("../apps/web/src/features/place.js");
 const {catalogue}=await import("../apps/api/src/modules/content/index.js");
 for(const kind of ["member","partner"]){
  const join=mount(new Join({}));Object.assign(join.state,{kind,i:6});
  const tree=nodes(join.render());assert.ok(tree.find(x=>x.type?.name==="Phone"));
  assert.equal(tree.find(x=>x.props.children==="가입 신청").props.disabled,true);
 }
 const reviews=mount(new Reviews({user:{role:"member",phoneVerified:false}}));
 reviews.state.options={general:true,verified:[]};
 const gate=nodes(reviews.render());
 assert.ok(!gate.some(x=>x.type?.name==="Phone"));assert.ok(gate.find(x=>x.type==="button"&&x.props.children.includes("리뷰 쓰기")));
 assert.ok(!nodes(reviews.render()).some(x=>x.type==="textarea"));
 reviews.props.user.phoneVerified=true;assert.ok(nodes(reviews.render()).find(x=>x.type==="textarea").props.minLength===15);
 const items=await catalogue(),p=items.find(x=>x.id==="demo-g2");
 const page=mount(new Place({id:p.id,items,prefs:{enabled:true,tags:[]},favs:[]}));
 Object.assign(page.state,{place:p,photos:[],rows:[{verified:true,text:long,kind:"예약 인증",score:5}]});
 const tree=nodes(page.render()),types=tree.map(x=>x.type?.name);
 assert.equal(tree.find(x=>x.type==="blockquote").props.children[0],long);
 assert.ok(types.indexOf("Reviews")>0&&types.indexOf("PlaceMap")>types.indexOf("Reviews")&&types.indexOf("Linked")>types.indexOf("PlaceMap"));
 // 연관 콘텐츠 묶음은 Linked가 준비된 뒤에 보여 준다.
 const strips=tree.find(x=>x.type?.name==="Linked").props.show([{title:"관련 스토어",rows:[p]}]);
 assert.deepEqual(strips.map(x=>[x.type.name,x.props.title,x.props.rows]),[["Strip","관련 스토어",[p]]]);
});
test("React console banner editor filters published products, partner preview and review metrics",async()=>{
 async function consoleModule(path){
   const code=readFileSync(path,"utf8").replace(/"\/src\/([^"]+)"/g,(_,s)=>JSON.stringify(new URL("../apps/web/src/"+s,import.meta.url).href));
   return import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
 }
 const {Banners}=await consoleModule("apps/admin/banners.js");
 const editor=mount(new Banners({items:[{id:"a",name:"흙",products:[{title:"물레"}]},{id:"b",active:false,name:"물레"}]}));
 editor.state.q="물레";
 assert.deepEqual(nodes(editor.render()).filter(x=>x.type==="option").map(x=>x.props.value),["","a"]);
 const {Entry}=await consoleModule("apps/partner/entry.js");
 const entry=mount(new Entry({tags:[],entry:{description:long}}));
 assert.ok(!nodes(entry.render()).some(x=>x.props.children==="소개 미리보기"));
 nodes(entry.render()).find(x=>x.type==="button"&&x.props.children==="미리보기").props.onClick();
 assert.ok(nodes(entry.render()).some(x=>x.props.children===long));
});
test("review metrics count published reviews only and distinguish phone from transaction",async()=>{
 const {reviewMetrics}=await import("../apps/web/src/shared/reviewMetrics.js");
 const rows=[{phoneVerified:true},{phoneVerified:true,verified:true,kind:"예약 인증"},{hidden:true,verified:true,kind:"구매 인증"}];
 assert.deepEqual(reviewMetrics(rows).map(x=>x[1]),["2/2 · 100%","1/2 · 50%","1/2 · 50%","0/2 · 0%"]);
 assert.equal(reviewMetrics([])[0][1],"—");
});
test("planner changes reflow automatic stops while chosen and confirmed times stay",async()=>{
 const {Planner}=await import("../apps/web/src/features/planner.js");
 const items=["a","b","c","d"].map(id=>({id,group:"관광지",tags:[],lat:35,lng:127}));
 const plan=mount(new Planner({items,favs:[],prefs:{enabled:true,tags:[]},user:{id:"plan47"}}));
 const date=plan.state.start;
 Object.assign(plan.state,{days:[["a","b","c","d"]],stopSettings:{b:{time:"13:00"}},records:[
   {date,placeId:"c",time:"17:00",status:"confirmed"},{date,placeId:"d",time:"15:00",status:"confirmed"}]});
 plan.updateStop("a",{time:"09:30"});
 assert.deepEqual(plan.state.days,[["a","b","d","c"]]);
 const inputs=nodes(plan.render()).filter(x=>x.type?.name==="TimeField"&&x.props.label!=="출발 시간");
 assert.deepEqual(inputs.map(x=>x.props.value),["09:30","13:00","15:00","17:00"]);
 assert.ok(inputs.slice(-2).every(x=>x.props.disabled));
});
