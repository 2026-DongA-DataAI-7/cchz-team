// v5.0.0 회원, 가게, 예약, 일정이 MySQL에 남는지 서버를 껐다 켜며 확인한다.
// 시험용 DB에서만 돈다: NADEURI_MYSQL_TEST=1과 이름이 _test로 끝나는 DB가 있어야 한다.
import test from "node:test";
import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join as join2} from "node:path";
const ready=process.env.NADEURI_MYSQL_TEST==="1"&&/_test$/.test(process.env.DB_NAME||"");
const root=fileURLToPath(new URL("..",import.meta.url)),PORT=4617,base="http://127.0.0.1:"+PORT;
const env={...process.env,DB_MODE:"mysql",PORT:String(PORT),PHONE_HASH_SECRET:"test-only-0123456789abcdef0123456789",OCTOMO_API_KEY:"test",BOOKING_OPEN:"1",NODE_ENV:"development",NODE_TEST_CONTEXT:""};
const run=Date.now().toString(36).slice(-6),wait=ms=>new Promise(r=>setTimeout(r,ms));
const PHOTO="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=";
let server,noise=[];
async function start(){
  server=spawn(process.execPath,["--import","./tests/fixtures/mysqlServer.mjs","apps/api/src/server.js"],{cwd:root,env,stdio:["ignore","pipe","pipe"]});
  let log="";
  for(const s of [server.stdout,server.stderr])s.on("data",x=>{log+=x;if(/저장 표시 없음|저장 실패|오류/.test(x))noise.push(String(x));});
  server.log=()=>log;
  for(let i=0;i<120;i++){
    if(log.includes("Ctrl+C"))return;
    if(server.exitCode!=null)break;
    await wait(250);
  }
  throw Error("서버가 켜지지 않았습니다.\n"+log);
}
// 갑자기 꺼져도 성공을 알린 저장은 남아야 하므로 정리할 틈을 주지 않는다.
async function stop(){
  // 강제로 끈 서버는 exitCode가 없고 signalCode만 남는다.
  if(!server||server.exitCode!=null||server.signalCode!=null)return;
  const gone=new Promise(r=>server.once("exit",r));
  server.kill("SIGKILL");
  await gone;
}
const restart=async()=>{await stop();await start();};
const client=()=>{
  let cookie="";
  const call=async(path,body,status=200,method=body===undefined?"GET":"POST",headers={})=>{
    const r=await fetch(base+"/api/"+path,{method,headers:{...(body===undefined?{}:{"Content-Type":"application/json"}),...(cookie?{Cookie:cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
    const set=r.headers.getSetCookie().map(x=>x.split(";")[0]);
    for(const one of set)cookie=[...cookie.split("; ").filter(x=>x&&!x.startsWith(one.split("=")[0]+"=")),one].join("; ");
    const text=await r.text();let value;
    try{value=JSON.parse(text);}catch{value=text;}
    if(status)assert.equal(r.status,status,path+" "+text.slice(0,300));
    return status?value:{status:r.status,value};
  };
  call.cookie=()=>cookie;
  return call;
};
const phone=()=>"010"+String(10000000+Math.floor(Math.random()*89999999));
async function join(call,id,extra={}){
  const mobileNum=phone(),{challenge}=await call("phone/start",{mobileNum}),{proof}=await call("phone/check",{mobileNum,challenge});
  const made=await call("register",{id,password:"password1",nickname:"시험"+id.slice(-4),email:id+"@example.com",terms:true,privacy:true,marketing:false,phoneProof:proof,...extra},201);
  return {...made,token:new URL(made.devLink).hash.slice(8)};
}
const day=n=>new Date(Date.now()+9*3600000+n*86400000).toISOString().slice(0,10);
test("MySQL 서버는 껐다 켜도 성공을 알린 저장을 모두 지킨다",{skip:!ready,timeout:420000},async t=>{
  t.after(stop);
  const made=spawnSync(process.execPath,["scripts/admin-create.js"],{cwd:root,env,input:"rootpass1\nrootpass1\n",encoding:"utf8"});
  assert.equal(made.status,0,made.stderr);
  const {default:mysql}=await import("mysql2/promise");
  const db=await mysql.createConnection({host:env.DB_HOST,port:+env.DB_PORT,user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_NAME,timezone:"Z"});
  // 남은 시험 가게가 예약 가능한 추천 자리를 차지하면 다음 시험이 흔들린다.
  t.after(async()=>{
    await db.query("UPDATE booking_offer o JOIN content c USING(content_id) SET o.is_active=0 WHERE c.service_id=?",[place||""]);
    await db.end();
  });
  const one=async(sql,...args)=>(await db.query(sql,args))[0][0];
  await start();
  assert.ok((await one("SELECT COUNT(*) n FROM public_recommendable_content WHERE is_demo=0")).n>=2,"공개하고 추천 허용을 켠 장소가 2곳 이상인 시험 DB가 필요합니다. docs/mysql-setup.md의 3번을 먼저 한다.");
  const user=client(),admin=client(),shop=client(),member="u_"+run,owner="s_"+run;
  let me,place,booking,hidden;
  await t.test("가입 확인 주소와 로그인은 서버를 다시 켜도 이어진다",async()=>{
    const {token}=await join(user,member);
    await restart();
    await user("verify",{token,password:"password1"});
    me=await user("login",{id:member,password:"password1"});
    await restart();
    assert.equal((await user("me")).user.id,me.id);
    const row=await one("SELECT * FROM `member` WHERE service_id=?",me.id);
    assert.equal(row.account_status,"active");
    assert.ok(!JSON.stringify(row).includes("password1"));
    assert.equal((await one("SELECT COUNT(*) n FROM member_consent WHERE member_id=?",row.member_id)).n,1);
  });
  await t.test("동의, 취향, 찜, 관심 없음, 프로필",async()=>{
    const items=(await user("catalogue")),liked=items[0].id;
    hidden=items[1].id;
    await user("favorites",{id:liked,on:true});
    await user("hidden",{ids:[hidden]});
    await user("profile",{nickname:"새이름",avatar:PHOTO});
    // 동의를 켜고 본 기록만 추천에 쓴다. 변경 번호도 서버를 다시 켠 뒤에 이어진다.
    await user("preferences",{tags:["도자기"]});
    const revision=async()=>{
      const r=await fetch(base+"/api/preferences",{headers:{Cookie:user.cookie()}});
      return [r.headers.get("x-consent-revision"),await r.json()];
    };
    const [first]=await revision();
    await user("preferences/consent",{enabled:true,version:3,base:first});
    const [second]=await revision();
    assert.notEqual(first,second);
    await user("switches",{alertSettings:{booking:false},marketing:true});
    for(const key of ["제주시","서귀포시"])await user("areas",{key});
    await user("showcase",{badge:0,honor:"감귤 마스터"});
    await restart();
    assert.deepEqual(await user("favorites"),[liked]);
    assert.ok(JSON.stringify(await user("hidden")).includes(hidden));
    const now=(await user("me")).user;
    assert.equal(now.nickname,"새이름");
    assert.deepEqual([now.badge,now.honor],[1,"감귤 마스터"]);
    assert.match(now.avatar,/^\/api\/photo\/[0-9a-f]{64}$/);
    assert.equal((await fetch(base+now.avatar)).headers.get("content-type"),"image/jpeg");
    assert.equal(now.alertSettings.booking,false);
    assert.equal(now.marketing.on,true);
    const [kept,pref]=await revision();
    assert.deepEqual([kept,pref.enabled,pref.tags],[second,true,["도자기"]]);
    await user("preferences/consent",{enabled:true,version:3,base:first},409);
    await user("preferences/consent",{enabled:false,version:3});
    await restart();
    assert.equal((await user("preferences")).enabled,false);
  });
  await t.test("사업자 신청, 승인, 가게 게시와 바로 공개",async()=>{
    const number=String(1000000000+Math.floor(Math.random()*8999999999)).slice(0,10);
    const {token}=await join(shop,owner,{kind:"partner",number,company:"시험상회"+run,representative:"홍길동",opened:"2020-01-01",address:"서울특별시 종로구 1",sector:"공방"});
    await shop("verify",{token,password:"password1"});
    await admin("login",{id:"showmethemoney",password:"rootpass1",area:"admin"});
    const waiting=(await admin("admin/overview")).members.find(x=>x.loginId===owner);
    await admin("admin/decision",{id:waiting.id,action:"approve"});
    await restart();
    await shop("login",{id:owner,password:"password1",area:"partner"});
    const entry={name:"시험공방"+run,category:"공방",address:"서울특별시 종로구 인사동길 1",region:"서울",lat:37.57,lng:126.98,description:"도자기를 만드는 곳",tags:["도자기"],cover:PHOTO,submit:true,
      products:[{type:"체험",title:"물레 체험",duration:60,price:30000}]};
    const saved=await shop("partner/entry",entry);
    await restart();
    assert.equal((await shop("partner/overview")).entry.state,"검토 중");
    await admin("admin/publish",{owner:waiting.id,review:saved.reviewId,approve:true});
    place=saved.id;
    await restart();
    const live=await user("places/"+place);
    assert.equal((live.place||live).name,entry.name);
    const current=(await shop("partner/overview")).entry;
    await shop("partner/entry",{...current,description:"새 소개",submit:true});
    await restart();
    assert.match(JSON.stringify(await user("places/"+place)),/새 소개/);
    assert.equal((await one("SELECT COUNT(*) n FROM content_revision r JOIN content c USING(content_id) WHERE c.service_id=?",place)).n>0,true);
  });
  const settings={type:"person",capacity:4,unitPrice:30000,minMinutes:60,maxMinutes:60,prepMinutes:0,start:"10:00",end:"18:00",times:["10:00","14:00"]};
  await t.test("예약 설정과 예약, 다른 사람과 겹친 예약, 외부 차단",async()=>{
    await shop("partner/settings",settings);
    await restart();
    const date=day(3),far=day(60);
    const slots=await user("slots?id="+place+"&date="+date);
    assert.deepEqual(slots.map(s=>[s.time,s.remaining]),[["10:00",4],["14:00",4]]);
    assert.equal((await user("slots?id="+place+"&date="+far)).length,2);
    // 조회만으로는 회차 줄을 만들지 않는다. 31일보다 먼 날도 예약 가능한 곳으로 추천한다.
    const rowsOf=async()=>Number((await one("SELECT COUNT(*) n FROM reservation_slot s JOIN booking_offer o USING(offer_id) JOIN content c USING(content_id) WHERE c.service_id=?",place)).n);
    const before=await rowsOf();
    for(const d of [far,"2500-01-01","9999-12-31"])assert.deepEqual((await user("slots?id="+place+"&date="+d)).map(s=>s.remaining),[4,4]);
    assert.equal(await rowsOf(),before);
    for(const d of [date,far])assert.ok(JSON.stringify((await user("feed",{requireAvailable:true,party:1,date:d})).sections).includes(place),d);
    for(const d of ["2027-02-31","2027-13-01","x"]){
      await shop("partner/day?date="+d,undefined,400);
      await shop("partner/adjust",{date:d,time:"10:00",action:"block",quantity:1,reason:"전화 예약"},400);
    }
    // 사업자가 뺀 시각은 회차 줄이 남아 있어도 예약되지 않는다.
    await shop("partner/settings",{...settings,times:["10:00"]});
    await user("booking/hold",{placeId:place,date,time:"14:00",quantity:1,accept:true,requestId:"request-gone"},409);
    await shop("partner/settings",settings);
    // 3명씩 네 번 동시에 잡으면 하나만 된다.
    const tries=await Promise.all([1,2,3,4].map(n=>user("booking/hold",{placeId:place,date,time:"10:00",quantity:3,accept:true,requestId:"request-"+n},0)));
    assert.equal(tries.filter(x=>x.status===201).length,1,JSON.stringify(tries));
    booking=tries.find(x=>x.status===201).value;
    const paid=await user("booking/pay",{id:booking.id});
    assert.ok(paid);
    const view=await shop("partner/day?date="+date);
    assert.deepEqual([view.slots[0].confirmed,view.slots[0].remaining],[3,1]);
    await shop("partner/adjust",{date,time:"10:00",action:"block",quantity:1,reason:"전화 예약"});
    await shop("partner/adjust",{date,time:"14:00",action:"capacity",quantity:8});
    await shop("partner/settings",{...settings,times:["14:00"]},409);
    await shop("partner/settings",{...settings,unitPrice:35000});
    await restart();
    const again=await shop("partner/day?date="+date);
    assert.deepEqual(again.slots.map(s=>[s.capacity,s.confirmed,s.blocked,s.remaining]),[[4,3,1,0],[8,0,0,8]]);
    assert.equal(again.reservations.length,1);
    assert.equal(again.offer.unitPrice,35000);
    const price=await one("SELECT before_price b,after_price a,actor_id FROM audit_log WHERE action='price_change' ORDER BY audit_id DESC LIMIT 1");
    assert.deepEqual([Number(price.b),Number(price.a)],[30000,35000]);
    assert.ok(price.actor_id);
    const list=await user("transactions");
    assert.equal(list[0].amount,90000);
    assert.ok((await shop("notifications")).notifications.some(n=>n.type==="booking"));
    // 알림을 끈 회원에게는 보내지 않는다.
    assert.ok(!(await user("notifications")).notifications.some(n=>n.type==="booking"));
  });
  await t.test("취소하면 자리가 돌아오고 사업자에게 알린다",async()=>{
    const id=(await user("transactions"))[0].id;
    await user("transactions/action",{id,action:"cancel",reason:"일정 변경"});
    await restart();
    assert.equal((await user("transactions"))[0].status,"cancelled");
    assert.equal((await user("slots?id="+place+"&date="+day(3)))[0].remaining,3);
    assert.ok((await shop("notifications")).notifications.some(n=>n.type==="cancel"));
  });
  await t.test("스토어 상품, 승인, 주문, 찜, 문의",async()=>{
    await shop("partner/store",{action:"save",placeId:place,title:"찻잔",category:"도자기",price:20000,stock:5,description:"손으로 빚은 찻잔",images:[PHOTO]});
    let item=(await admin("admin/store")).items.find(x=>x.title==="찻잔"&&x.placeId===place);
    await admin("admin/store",{action:"approve",id:item.id,revision:item.revision});
    await restart();
    item=(await user("store?id="+item.id)).item;
    const order={action:"order",id:item.id,revision:item.revision,price:20000,quantity:2,note:"",accept:true,requestId:"r"+run};
    const first=await user("store",order),twice=await user("store",order);
    assert.equal(first.id,twice.id);
    await user("store",{action:"like",id:item.id,value:true});
    await user("store",{action:"ask",id:item.id,text:"크기가 궁금해요"});
    await restart();
    const now=await user("store?id="+item.id);
    assert.deepEqual([now.item.stock,now.item.likes,now.questions.length],[3,1,1]);
    const desk=await shop("partner/store");
    assert.equal(desk.orders.length,1);
    await shop("partner/store",{action:"respond",id:desk.orders[0].id,status:"declined"});
    await restart();
    assert.equal((await user("store?id="+item.id)).item.stock,5);
  });
  await t.test("리뷰와 문의",async()=>{
    await user("reviews",{action:"save",place,score:5,text:"흙을 만지는 시간이 정말 좋았어요. 다음에 또 갈게요.",images:[PHOTO]});
    await user("inbox",{type:"기타",text:"문의합니다",title:"문의"});
    await restart();
    const [review]=await user("reviews?place="+place);
    assert.equal(review.score,5);
    assert.match(JSON.stringify(review),/\/api\/photo\//);
    await shop("reviews",{action:"reply",id:review.id,text:"고맙습니다"});
    const ticket=(await admin("admin/overview")).tickets.find(x=>x.owner===me.id);
    await admin("admin/answer",{id:ticket.id,answer:"답변입니다",text:"답변입니다"});
    await restart();
    assert.match(JSON.stringify(await user("reviews?place="+place)),/고맙습니다/);
    assert.match(JSON.stringify(await user("inbox")),/답변입니다/);
  });
  await t.test("일정은 번호가 맞을 때만 저장하고 표에도 남는다",async()=>{
    const plan={name:"서울 나들이",length:"1박 2일",start:day(5),mode:"walk",party:2,days:[[place,"none-such"],[hidden]],stopSettings:[{[place]:{time:"10:30",minutes:60}},{}]};
    assert.deepEqual(await user("plans"),{rev:0,current:null,saved:[]});
    assert.deepEqual(await user("plans",{base:0,current:plan,saved:[plan]}),{rev:1});
    await restart();
    const got=await user("plans");
    assert.deepEqual(got.saved,[plan]);
    assert.deepEqual(got.current,plan);
    const late=await user("plans",{base:0,current:null,saved:[]});
    assert.equal(late.conflict,true);
    assert.equal(late.saved.length,1);
    const row=await one("SELECT COUNT(*) n FROM travel_plan_item i JOIN travel_plan p USING(plan_id) JOIN `member` m USING(member_id) WHERE m.service_id=?",me.id);
    assert.equal(row.n,4);
    await user("plans",{base:1,current:null,saved:Array(101).fill(plan)},400);
    const stop=await one("SELECT day_no,sort_order,visit_time,stay_minutes FROM travel_plan_item i JOIN travel_plan p USING(plan_id) JOIN `member` m USING(member_id) WHERE m.service_id=? AND visit_time IS NOT NULL LIMIT 1",me.id);
    assert.deepEqual([stop.day_no,stop.sort_order,stop.visit_time,stop.stay_minutes],[1,1,"10:30:00",60]);
  });
  await t.test("다른 기기가 저장하는 동안 읽어도 번호와 일정이 어긋나지 않는다",async()=>{
    const plan=n=>({name:"동시 "+n,length:"반나절",start:day(5),mode:"walk",party:1,days:[[place]]});
    let {rev}=await user("plans");
    const reads=[],state={done:false},reader=async()=>{while(!state.done)reads.push(await user("plans"));};
    const all=[reader(),reader(),reader(),reader()];
    for(let i=0;i<60;i++)({rev}=await user("plans",{base:rev,current:plan(rev+1),saved:[plan(rev+1)]}));
    state.done=true;
    await Promise.all(all);
    assert.ok(reads.length>60);
    for(const x of reads.filter(x=>x.rev>1))assert.deepEqual([x.current?.name,x.saved.map(p=>p.name)],["동시 "+x.rev,["동시 "+x.rev]]);
    // 추천 동의도 방금 거둔 것을 모른 채 새 번호를 받지 않는다. 그 번호로는 다시 켤 수 있기 때문이다.
    const look=async()=>{const r=await fetch(base+"/api/preferences",{headers:{Cookie:user.cookie()}});return [r.headers.get("x-consent-revision"),(await r.json()).enabled];};
    for(let i=0;i<25;i++){
      await user("preferences/consent",{enabled:true,version:3,base:(await look())[0]});
      const [on]=await look(),seen=await Promise.all([look(),user("preferences/consent",{enabled:false,version:3}),look(),look(),look(),look()]);
      for(const x of seen)if(Array.isArray(x)&&x[1])assert.equal(x[0],on);
    }
  });
  await t.test("표에만 있던 일정은 첫 저장에 지워지지 않고 이 기기의 일정과 합칠 수 있다",async()=>{
    const old=client(),{token}=await join(old,"o_"+run);
    await old("verify",{token,password:"password1"});
    const {id}=await old("login",{id:"o_"+run,password:"password1"}),{n:member}=await one("SELECT member_id n FROM `member` WHERE service_id=?",id);
    const {n:content}=await one("SELECT content_id n FROM content WHERE service_id=?",place);
    const [made]=await db.query("INSERT INTO travel_plan(member_id,service_id,plan_name,mode,nights,start_date,plan_length,party_size) VALUES(?,?,'예전 일정','walk',2,'2027-01-05','overnight',3)",[member,"old-"+run]);
    await db.query("INSERT INTO travel_plan_item(plan_id,content_id,day_no,sort_order,visit_time,stay_minutes) VALUES(?,?,1,1,'10:30',60),(?,?,3,1,NULL,NULL)",[made.insertId,content,made.insertId,content]);
    const mine={name:"새 일정",length:"반나절",start:day(3),mode:"car",party:2,days:[[place]]};
    // 화면이 먼저 읽지 않고 바로 저장해도 지우지 않고 예전 일정을 돌려준다.
    const first=await old("plans",{base:0,current:mine,saved:[]});
    assert.equal(first.conflict,true);
    assert.equal(first.saved.length,1);
    const [{savedAt,...kept}]=first.saved;
    assert.deepEqual(kept,{name:"예전 일정",region:"전체",start:"2027-01-05",length:"연박",nights:2,mode:"walk",party:3,days:[[place],[],[place]],stopSettings:[{[place]:{time:"10:30",minutes:60}},{},{}]});
    assert.ok(Date.parse(savedAt));
    const both=await Promise.all([old("plans"),old("plans")]);
    assert.deepEqual(both.map(x=>[x.rev,x.saved.length]),[[1,1],[1,1]]);
    await old("plans",{base:1,current:mine,saved:first.saved});
    await restart();
    assert.deepEqual((await old("plans")).saved,first.saved);
    assert.equal((await one("SELECT COUNT(*) n FROM travel_plan WHERE member_id=?",member)).n,2);
  });
  await t.test("회원을 저장하지 못하면 같은 휴대폰 인증으로 다시 가입할 수 있고, 저장한 뒤에는 쓸 수 없다",async()=>{
    const call=client(),mobileNum=phone(),{challenge}=await call("phone/start",{mobileNum}),{proof}=await call("phone/check",{mobileNum,challenge});
    const form=n=>({id:"p"+n+"_"+run,password:"password1",nickname:"다시"+n,email:"p"+n+run+"@example.com",terms:true,privacy:true,marketing:false,phoneProof:proof});
    await db.query("RENAME TABLE member_consent TO member_consent_away");
    try{await call("register",form(1),503);}
    finally{await db.query("RENAME TABLE member_consent_away TO member_consent");}
    await call("register",form(1),201);
    await call("register",form(2),403);
  });
  await t.test("승인 목록에 있는 곳만 공개한다",async()=>{
    const dir=mkdtempSync(join2(tmpdir(),"publish-")),file=n=>join2(dir,n),ids=["pub-a-"+run,"pub-b-"+run,"pub-c-"+run];
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    for(const id of ids)await db.query("INSERT INTO content(service_id,category_id,content_name,original_category,recommend_yn) SELECT ?,MIN(category_id),?,'시험',? FROM category",[id,"공개 시험",id.startsWith("pub-b")?"Y":"N"]);
    // c는 다른 장소와 겹치는 줄이라 목록에 있어도 공개하지 않는다.
    await db.query("UPDATE content c JOIN content a ON a.service_id=? SET c.duplicate_of=a.content_id WHERE c.service_id=?",[ids[0],ids[2]]);
    const state=async()=>(await db.query("SELECT publication_status s FROM content WHERE service_id IN (?) ORDER BY service_id",[ids]))[0].map(x=>x.s).join();
    const run2=(...args)=>{const r=spawnSync(process.execPath,["scripts/publish.js",...args],{cwd:root,env,encoding:"utf8"});return [r.status,r.stdout+r.stderr];};
    await stop();
    try{
      assert.equal(run2("--candidates",file("all.csv"))[0],0);
      const all=readFileSync(file("all.csv"),"utf8");
      assert.ok(all.includes(ids[0])&&all.includes(ids[1])&&!all.includes(ids[2]));
      assert.match(run2("--candidates",file("all.csv"))[1],/이미 있습니다/);
      writeFileSync(file("ok.csv"),"\uFEFFservice_id,이름\r\n\""+ids[0]+"\",\"공개 시험\"\r\n");
      const [code,said]=run2("--approved",file("ok.csv")),number=said.match(/확인 번호 (\w+)/)[1];
      assert.equal(code,0);
      assert.equal(await state(),"draft,draft,draft");
      // 건수가 같아도 다른 장소가 들어가면 번호가 달라 멈춘다.
      writeFileSync(file("swap.csv"),ids[1]);
      assert.equal(run2("--approved",file("swap.csv"),"--apply",number)[0],1);
      writeFileSync(file("bad.csv"),ids[0]+"\n"+ids[2]);
      assert.match(run2("--approved",file("bad.csv"))[1],/공개할 수 없거나/);
      assert.equal(await state(),"draft,draft,draft");
      // 번호를 받은 뒤에 DB가 달라졌으면 같은 목록이어도 멈춘다.
      await db.query("UPDATE content SET publication_status='public' WHERE service_id=?",[ids[0]]);
      const late=run2("--approved",file("ok.csv"),"--apply",number);
      assert.equal(late[0],1);
      assert.match(late[1],/확인 번호가 다릅니다/);
      await db.query("UPDATE content SET publication_status='draft' WHERE service_id=?",[ids[0]]);
      assert.equal(run2("--approved",file("ok.csv"),"--apply",number)[0],0);
      assert.equal(await state(),"public,draft,draft");
      assert.deepEqual((await one("SELECT change_data d FROM audit_log WHERE target_ref=? ORDER BY audit_id DESC LIMIT 1",number)).d,{places:[ids[0]]});
      // 공개만으로는 추천 허용이 켜지지 않는다. 따로 승인하고 다른 확인 번호를 써야 한다.
      const visible=async()=>Number((await one("SELECT COUNT(*) n FROM public_recommendable_content WHERE service_id IN (?)",ids)).n);
      assert.match(said,/1곳은 추천 허용이 꺼져/);
      assert.equal(await visible(),0);
      assert.equal(run2("--recommend",file("ok.csv"),"--apply",number)[0],1);
      assert.match(run2("--recommend",file("swap.csv"))[1],/공개되지 않았거나/);
      const turn=run2("--recommend",file("ok.csv"))[1].match(/확인 번호 (\w+)/)[1];
      assert.equal(await visible(),0);
      assert.equal(run2("--recommend",file("ok.csv"),"--apply",turn)[0],0);
      assert.equal(await visible(),1);
    }finally{
      await db.query("UPDATE content SET publication_status='suspended' WHERE service_id IN (?)",[ids]);
      await start();
    }
  });
  await t.test("장소 9천 곳을 한 줄에 적은 큰 기록이 있어도 운영 기록을 읽고 서버가 켜진다",async()=>{
    // 예전 공개 도구는 바꾼 곳을 한 줄에 다 적었다. 그 줄은 MySQL 기본 정렬 메모리(256KB)보다 크다.
    const big=JSON.stringify({places:Array.from({length:9348},(_,i)=>"place_"+run+"_"+String(i).padStart(18,"0"))});
    assert.ok(big.length>290000);
    const {recentAudits}=await import("../apps/api/src/infrastructure/tables/voices.js");
    await stop();
    const [{insertId}]=await db.query("INSERT INTO audit_log(action,target_type,target_ref,change_data) VALUES('장소 공개','content',?,?)",["big-"+run,big]);
    try{
      // 회원 표가 거의 비어 보이면 MySQL은 두 표를 합친 뒤에 정렬한다. 가끔 고르는 그 실행 계획을 힌트로 늘 고르게 한다.
      const worst={query:(sql,args)=>db.query(sql.replace(/^SELECT /,"SELECT /*+ NO_INDEX(m) */ "),args)};
      const rows=await recentAudits(worst);
      assert.equal(rows[0].target,"big-"+run);
      assert.equal(rows[0].places.length,9348);
      assert.ok(rows.length>1&&rows.length<=500);
      // 실제 표에 큰 기록이 든 채로 서버를 켠다.
      await start();
      assert.doesNotMatch(server.log(),/SORTMEMORY|sort memory/i);
      assert.equal((await fetch(base+"/")).status,200);
    }finally{
      await stop();
      await db.query("DELETE FROM audit_log WHERE audit_id=?",[insertId]);
      await start();
    }
  });
  await t.test("관리자의 태그, 축제, 배너, 검수",async()=>{
    const name="시험태그"+run,tags=await admin("admin/tags");
    await admin("admin/tags",{action:"save",name,groups:[tags.groups[0].id],aliases:[name+"별칭"],revision:tags.revision});
    const target=(await admin("admin/overview")).managed.find(x=>x.id===hidden);
    await admin("admin/quality",{id:hidden,name:"고친 이름"+run,description:target.description||"소개",address:target.address||"서울",suspended:false,operation:"정상 영업",reason:"시험"});
    const period={startsOn:day(0),endsOn:day(2),yearly:false,always:false,closedOn:"",noticeDays:0};
    const festival=await admin("admin/festivals",{kind:"축제",name:"등불 축제"+run,address:"경상북도 경주시",description:"시험 축제",hours:"",displayPrice:"5000",lat:"",lng:"",cover:PHOTO,revision:null,periods:[period]});
    const banner=(await admin("admin/banners"))[0];
    await admin("admin/banners",{...banner,title:"배너"+run});
    await restart();
    const now=await admin("admin/tags"),mine=now.tags.find(x=>x.name===name);
    assert.deepEqual([mine.active,mine.aliases],[true,[name+"별칭"]]);
    assert.equal((await user("places/"+hidden)).place.name,"고친 이름"+run);
    assert.equal((await user("places/"+festival.id)).place.name,"등불 축제"+run);
    assert.equal((await one("SELECT COUNT(*) n FROM content_event e JOIN content c USING(content_id) WHERE c.service_id=?",festival.id)).n,1);
    assert.equal((await admin("admin/banners")).find(x=>x.id===banner.id).title,"배너"+run);
    // 악센트만 다른 이름은 표가 같은 이름으로 본다. 먼저 있던 이름을 덮지 않고 미리 알린다.
    await admin("admin/tags",{action:"save",name:"Cafe"+run,groups:[],revision:now.revision});
    let rev=now.revision+1;
    await admin("admin/tags",{action:"save",name:"Café"+run,groups:[],revision:rev},409);
    await admin("admin/tags",{action:"group",name:"Gage"+run,revision:rev++});
    await admin("admin/tags",{action:"group",name:"Gagé"+run,revision:rev},409);
    assert.equal((await one("SELECT name FROM tag_group WHERE name=?","Gage"+run)).name,"Gage"+run);
    now.revision=rev;
    // 되돌려 두고, 지운 축제는 목록에서만 내린다.
    await admin("admin/banners",banner);
    await admin("admin/tags",{action:"toggle",id:mine.id,active:false,revision:now.revision});
    const row=(await admin("admin/festivals")).find(x=>x.id===festival.id);
    await admin("admin/festivals/delete",{id:festival.id,revision:row.revision});
    await restart();
    await user("places/"+festival.id,undefined,404);
    assert.equal((await admin("admin/tags")).tags.find(x=>x.name===name).active,false);
    assert.equal((await one("SELECT COUNT(*) n FROM content WHERE service_id=?",festival.id)).n,1);
    assert.ok((await admin("admin/overview")).audit.some(x=>x.action==="배너 저장"));
  });
  await t.test("분류 이름이 공방/주조로 남은 DB에서도 가게와 축제를 저장한다",async()=>{
    // 품질정제 최종 DB는 분류와 태그 묶음의 이름이 공방/주조다. 이미 그 이름인 DB에서는 바꾸지 않고 그대로 확인한다.
    const rename=async(from,to)=>{
      const [done]=await db.query("UPDATE category SET category_name=? WHERE category_name=?",[to,from]);
      await db.query("UPDATE tag_group SET name=?,normalized_name=? WHERE name=?",[to,to,from]);
      return done.affectedRows>0;
    };
    const renamed=await rename("액티비티","공방/주조");
    try{
      await restart();
      assert.equal((await one("SELECT COUNT(*) n FROM category WHERE category_name='공방/주조'")).n,1);
      const groups=(await user("tags")).groups.map(g=>g.name);
      assert.ok(groups.includes("액티비티")&&!groups.includes("공방/주조"));
      const current=(await shop("partner/overview")).entry;
      await shop("partner/entry",{...current,description:"이름이 다른 DB에서 고친 소개",submit:true});
      const period={startsOn:day(0),endsOn:day(2),yearly:false,always:false,closedOn:"",noticeDays:0};
      const festival=await admin("admin/festivals",{kind:"축제",name:"탈춤 축제"+run,address:"경상북도 안동시",description:"시험 축제",hours:"",displayPrice:"",lat:"",lng:"",cover:PHOTO,revision:null,periods:[period]});
      await restart();
      assert.match(JSON.stringify(await user("places/"+place)),/이름이 다른 DB에서 고친 소개/);
      assert.equal((await user("places/"+festival.id)).place.group,"액티비티");
      const row=(await admin("admin/festivals")).find(x=>x.id===festival.id);
      await admin("admin/festivals/delete",{id:festival.id,revision:row.revision});
    }finally{
      if(renamed){await rename("공방/주조","액티비티");await restart();}
    }
  });
  await t.test("DB에 저장하지 못하면 실패로 답하고 바뀌기 전으로 돌아간다",async()=>{
    const before=await user("favorites");
    await db.query("RENAME TABLE review TO review_away");
    try{
      const failed=await user("reviews",{action:"save",place,score:1,text:"저장되면 안 되는 리뷰입니다. 열 자를 넘깁니다."},0);
      assert.ok(failed.status>=500||failed.status===400||failed.status===409,JSON.stringify(failed));
      await user("switches",{alertSettings:{order:false}});
      await user("reviews",{action:"save",id:(await user("mine"))[0].id,place,score:1,text:"저장되면 안 되는 리뷰입니다. 열 자를 넘깁니다."},503);
      assert.equal((await user("mine"))[0].score,5);
    }finally{await db.query("RENAME TABLE review_away TO review");}
    assert.equal((await user("me")).user.alertSettings.order,false);
    assert.deepEqual(await user("favorites"),before);
  });
  // 아래 시험은 저장을 일부러 실패시킨다. table의 action(DELETE, UPDATE)을 막는 트리거를 걸고 work를 돈다.
  const failing=async(name,action,table,work)=>{
    await db.query("CREATE TRIGGER "+name+" BEFORE "+action+" ON "+table+" FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test'");
    try{await work();}finally{await db.query("DROP TRIGGER "+name);}
  };
  const canFail=()=>failing("can_"+run,"DELETE","app_record",async()=>{}).then(()=>true,()=>false);
  const records=async uid=>Number((await one("SELECT COUNT(*) n FROM app_record WHERE record_kind='sessions' AND JSON_UNQUOTE(JSON_EXTRACT(record_data,'$.id'))=?",uid)).n);
  const extra=async uid=>(await one("SELECT record_data d FROM app_record WHERE record_kind='member' AND record_key=?",uid)).d;
  const fresh=async id=>{
    const call=client(),{token}=await join(call,id);
    await call("verify",{token,password:"password1"});
    return {call,uid:(await call("login",{id,password:"password1"})).id};
  };
  await t.test("관리자가 정지한 회원은 바로 끊기고, 로그인 기록을 지우지 못해도, 바로 풀어도, 서버를 다시 켜도 되살아나지 않는다",async t2=>{
    if(!await canFail())return t2.skip("트리거를 만들 권한이 없는 DB 계정");
    const id="x_"+run,{call:old,uid}=await fresh(id),{call:bystander,uid:uid2}=await fresh("w_"+run),again=client(),late=client();
    await failing("fail_del_"+run,"DELETE","app_record",async()=>{
      await admin("admin/member",{id:uid,action:"suspend",reason:"도용 신고"});
      assert.equal((await old("me")).user,null,"정지하면 바로 끊긴다");
      assert.deepEqual([(await extra(uid)).auth,(await extra(uid)).blocked.reason],[1,"도용 신고"]);
      assert.match((await client()("login",{id,password:"password1"},403)).error,/정지/);
      // 1분도 지나기 전에 정지를 푼다.
      await admin("admin/member",{id:uid,action:"resume"});
      assert.equal((await extra(uid)).auth,2,"번호는 내려가지 않는다");
      assert.equal((await extra(uid)).blocked,undefined);
      await wait(2500);
      assert.equal(await records(uid),1,"로그인 기록은 지우지 못해 DB에 남아 있다");
      assert.equal((await old("me")).user,null,"풀어도 전에 한 로그인은 쓸 수 없다");
      // 로그인 기록을 지우지 못하는 동안에도 새 로그인과 다른 회원의 로그인은 된다.
      await again("login",{id,password:"password1"});
      assert.equal((await again("me")).user.id,uid);
      await late("login",{id:"w_"+run,password:"password1"});
      assert.equal((await late("me")).user.id,uid2);
      assert.equal((await bystander("me")).user.id,uid2,"다른 회원이 전에 한 로그인도 그대로다");
      // 로그아웃은 기록을 지우지 못하면 실패로 알린다.
      await late("logout",{},503);
      assert.equal((await late("me")).user.id,uid2);
      await stop();
    });
    await start();
    assert.equal((await old("me")).user,null,"서버를 다시 켠 뒤");
    assert.equal((await again("me")).user.id,uid);
    assert.equal((await bystander("me")).user.id,uid2);
    // 지울 수 있게 되면 쓸 수 없는 기록만 지운다.
    await wait(1500);
    assert.equal(await records(uid),1);
    await late("logout",{});
    assert.equal((await late("me")).user,null);
    assert.equal(await records(uid2),1);
  });
  await t.test("회원을 저장하지 못하면 정지도 실패로 알리고, 서버를 다시 켜도 정지되지 않은 채다",async t2=>{
    if(!await canFail())return t2.skip("트리거를 만들 권한이 없는 DB 계정");
    const id="v_"+run,{call:mine,uid}=await fresh(id);
    await failing("fail_member_"+run,"UPDATE","`member`",async()=>{
      await admin("admin/member",{id:uid,action:"suspend",reason:"저장 실패 시험"},503);
      assert.equal((await mine("me")).user.id,uid,"정지가 실패했으니 로그인은 그대로다");
      assert.equal((await admin("admin/overview")).members.find(x=>x.id===uid).blocked,undefined);
    });
    assert.equal((await extra(uid)).auth,undefined);
    await restart();
    assert.equal((await mine("me")).user.id,uid);
    // 저장이 되면 정지된다.
    await admin("admin/member",{id:uid,action:"suspend",reason:"다시"});
    assert.equal((await mine("me")).user,null);
    await restart();
    assert.equal((await mine("me")).user,null);
    await client()("login",{id,password:"password1"},403);
  });
  await t.test("정지 저장에 실패하면 그 앞뒤로 돈 로그인 기록 정리도 그 회원의 로그인을 지우지 않는다",async t2=>{
    if(!await canFail())return t2.skip("트리거를 만들 권한이 없는 DB 계정");
    // 1분마다 도는 정리를 0.1초마다 돌려, 저장하는 동안 정리가 줄을 서게 한다.
    env.TEST_TIDY_MS="100";
    try{
      await restart();
      const {call:mine,uid}=await fresh("t1_"+run),{call:other,uid:uid2}=await fresh("t2_"+run),{call:third,uid:uid3}=await fresh("t3_"+run);
      const fail="SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test';";
      const guard=async(name,body,work)=>{
        await db.query("CREATE TRIGGER "+name+" BEFORE UPDATE ON `member` FOR EACH ROW BEGIN "+body+" END");
        try{await work();}finally{await db.query("DROP TRIGGER "+name);}
      };
      // 정지를 저장하는 0.6초 동안 정리가 줄을 서고, 그 저장에 실패한다.
      await guard("slow_fail_"+run,"DO SLEEP(0.6); "+fail,async()=>{
        await admin("admin/member",{id:uid,action:"suspend",reason:"느린 저장 실패"},503);
        await wait(700);
        assert.equal((await mine("me")).user.id,uid,"정지가 실패했으니 로그인은 그대로다");
        assert.equal(await records(uid),1);
      });
      // 다른 회원의 저장이 0.6초 도는 동안 정리가 줄을 서고, 그 뒤에 들어온 정지가 정리 다음 차례에 저장하다 실패한다.
      await guard("slow_then_fail_"+run,"IF NEW.service_id='"+uid2+"' THEN DO SLEEP(0.6); END IF; IF NEW.service_id='"+uid+"' THEN "+fail+" END IF;",async()=>{
        const slow=other("profile",{nickname:"느린"+run.slice(-3)});
        await wait(250);
        await admin("admin/member",{id:uid,action:"suspend",reason:"정리 뒤 저장 실패"},503);
        await slow;
        await wait(700);
        assert.equal((await mine("me")).user.id,uid,"정지가 실패했으니 로그인은 그대로다");
        assert.equal(await records(uid),1);
      });
      // 대조: 정지가 저장되면 정리가 그 회원의 로그인 기록을 지운다. 위에서도 정리가 돌고 있었다는 뜻이다.
      await admin("admin/member",{id:uid3,action:"suspend",reason:"저장됨"});
      await wait(1000);
      assert.equal((await third("me")).user,null);
      assert.equal(await records(uid3),0);
    }finally{
      delete env.TEST_TIDY_MS;
      await restart();
    }
  });
  await t.test("앱에서 비밀번호를 바꾸면 바꾼 화면만 이어지고, 관리자 권한을 바꾼 회원은 새로 로그인해야 한다",async()=>{
    const id="y_"+run,{call:here,uid}=await fresh(id),there=client();
    await there("login",{id,password:"password1"});
    await here("profile",{current:"password1",password:"password2"});
    assert.equal((await here("me")).user.id,uid);
    assert.equal((await there("me")).user,null);
    await restart();
    assert.equal((await here("me")).user.id,uid,"서버를 다시 켜도 바꾼 화면은 이어진다");
    assert.equal((await there("me")).user,null);
    await client()("login",{id,password:"password1"},401);
    // 권한은 최고 관리자만 바꾼다. 바뀐 회원이 전에 한 로그인은 쓸 수 없다.
    await admin("admin/member",{id:uid,action:"role",role:"admin"});
    assert.equal((await here("me")).user,null);
    assert.equal((await one("SELECT role FROM `member` WHERE service_id=?",uid)).role,"admin");
    const desk=client();
    await desk("login",{id,password:"password2",area:"admin"});
    await desk("admin/member",{id:uid,action:"role",role:"member"},403);
    await desk("admin/member",{login:"showmethemoney",action:"suspend",reason:"x"},403);
    await admin("admin/member",{id:uid,action:"role",role:"member"});
    await desk("admin/overview",undefined,403);
    await restart();
    await desk("admin/overview",undefined,403);
    await client()("login",{id,password:"password2",area:"admin"},403);
  });
  await t.test("터미널 명령은 켜져 있는 서버의 같은 기능으로 정지하고 푼다",async()=>{
    const id="t_"+run,{call:mine,uid}=await fresh(id);
    const run2=(args,input="showmethemoney\nrootpass1\n")=>spawnSync(process.execPath,["scripts/member.js",...args],{cwd:root,env,input,encoding:"utf8"});
    const done=run2(["suspend",id,"터미널","시험"]);
    assert.equal(done.status,0,done.stderr);
    assert.match(done.stdout,/정지했습니다/);
    assert.doesNotMatch(done.stdout+done.stderr,/rootpass1/);
    assert.equal((await mine("me")).user,null);
    assert.equal((await extra(uid)).blocked.reason,"터미널 시험");
    assert.equal(run2(["resume",id]).status,0);
    assert.equal((await mine("me")).user,null);
    await mine("login",{id,password:"password1"});
    // 틀린 비밀번호, 없는 회원, 틀린 쓰임, 꺼진 서버는 실패로 끝난다.
    const wrong=run2(["suspend",id,"x"],"showmethemoney\nwrongpass1\n");
    assert.equal(wrong.status,1);
    assert.match(wrong.stderr,/로그인하지 못했습니다/);
    assert.match(run2(["suspend","nobody_"+run,"x"]).stderr,/찾을 수 없습니다/);
    assert.match(run2(["suspend",id]).stderr,/사용법/);
    assert.match(run2(["resume",id,"--port=1"]).stderr,/서버에 닿지 못했습니다/);
    assert.equal((await mine("me")).user.id,uid);
  });
  await t.test("관리자 비밀번호를 바꾸면 로그인 기록이 남아 있어도 전에 로그인한 화면은 쓸 수 없다",async t2=>{
    if(!await canFail())return t2.skip("트리거를 만들 권한이 없는 DB 계정");
    const old=client(),change=password=>spawnSync(process.execPath,["scripts/admin-create.js"],{cwd:root,env,input:password+"\n"+password+"\n",encoding:"utf8"});
    await old("login",{id:"showmethemoney",password:"rootpass1",area:"admin"});
    const rootId=(await old("me")).user.id;
    await stop();
    try{
      // 로그인 기록을 지울 수 없어도 비밀번호는 바뀌고 인증 번호가 오른다.
      let changed;
      await failing("fail_root_"+run,"DELETE","app_record",async()=>{changed=change("rootpass2");});
      assert.equal(changed.status,0,changed.stderr);
      assert.ok(await records(rootId)>=1);
      await start();
      assert.equal((await old("me")).user,null);
      await client()("login",{id:"showmethemoney",password:"rootpass1",area:"admin"},401);
      await client()("login",{id:"showmethemoney",password:"rootpass2",area:"admin"});
      // 비밀번호와 인증 번호 중 하나라도 저장하지 못하면 둘 다 그대로다.
      await stop();
      await failing("fail_root2_"+run,"UPDATE","app_record",async()=>{changed=change("rootpass3");});
      assert.equal(changed.status,1);
      await start();
      await client()("login",{id:"showmethemoney",password:"rootpass3",area:"admin"},401);
      await stop();
      assert.equal(change("rootpass1").status,0);
    }finally{
      await restart();
      await admin("login",{id:"showmethemoney",password:"rootpass1",area:"admin"});
    }
  });
  await t.test("저장 표시를 빠뜨린 곳이 없다",async()=>{
    await wait(300);
    assert.deepEqual(noise.filter(x=>!/저장 실패/.test(x)),[]);
  });
  await t.test("한 DB에는 서버를 하나만 켠다",async()=>{
    const second=spawn(process.execPath,["apps/api/src/server.js"],{cwd:root,env:{...env,PORT:"4618"},stdio:["ignore","ignore","pipe"]});
    let said="";
    second.stderr.on("data",x=>{said+=x;});
    assert.notEqual(await new Promise(r=>second.once("exit",r)),0);
    assert.match(said,/이미 켜져/);
    // 계정을 DB에 직접 쓰는 명령도 서버가 켜져 있으면 돌지 않는다. 켜진 서버 몰래 계정이 바뀌는 일이 없다.
    const create=spawnSync(process.execPath,["scripts/admin-create.js"],{cwd:root,env,input:"rootpass9\nrootpass9\n",encoding:"utf8"});
    assert.equal(create.status,1);
    assert.match(create.stderr,/이미 켜져/);
    await client()("login",{id:"showmethemoney",password:"rootpass9",area:"admin"},401);
  });
  await t.test("탈퇴하면 개인정보를 비우고 예약 기록만 남긴다",async()=>{
    await user("me",{password:"password1"},200,"DELETE");
    const row=await one("SELECT * FROM `member` WHERE service_id=?",me.id);
    assert.equal(row.account_status,"withdrawn");
    assert.equal(row.email,null);
    assert.equal(row.phone_hash,null);
    assert.equal((await one("SELECT COUNT(*) n FROM travel_plan WHERE member_id=?",row.member_id)).n,0);
    assert.equal((await one("SELECT COUNT(*) n FROM app_record WHERE record_key LIKE ?",me.id+"%")).n,0);
    assert.ok((await one("SELECT COUNT(*) n FROM reservation_hold h JOIN booking_owner b USING(owner_id) WHERE b.member_id=?",row.member_id)).n>0);
    await restart();
    await user("login",{id:member,password:"password1"},401);
  });
});
