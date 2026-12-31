// 로그인을 계정의 인증 번호로 확인하는지, 정지와 권한 변경이 정해진 대로만 되는지 본다. 실제 DB로 보는 것은 mysql500.test.js에 있다.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {kept,discard} from "../apps/api/src/infrastructure/kept.js";
import {gate} from "../apps/api/src/modules/identity/access.js";
import {standing} from "../apps/api/src/modules/identity/standing.js";
import {members} from "../apps/api/src/infrastructure/tables/members.js";
import {recentAudits} from "../apps/api/src/infrastructure/tables/voices.js";
const person=(id,more={})=>({id,loginId:id,status:"active",role:"member",hash:"h1",salt:"s1",...more});
let made=0;
function setup(...people){
  const users=kept("access-users-"+made++),sessions=kept("access-sessions-"+made++),removed=[];
  for(const u of people)users.set(u.id,u);
  const access=gate(users,sessions,async(store,keys)=>{const list=typeof keys==="function"?keys():keys;removed.push(...list);for(const key of list)store.forget(key);});
  return {users,sessions,removed,access};
}
test("정지, 권한 변경, 비밀번호 변경으로 번호가 오르면 로그인 기록이 남아 있어도 쓸 수 없다",()=>{
  const {users,sessions,access}=setup(person("a"),person("b"));
  access.open("ka",users.get("a"));
  access.open("kb",users.get("b"));
  assert.equal(access.user("ka").id,"a");
  access.cut(users.get("a"));
  assert.equal(users.get("a").auth,1);
  assert.equal(sessions.has("ka"),true,"로그인 기록은 지우지 않는다");
  assert.equal(access.user("ka"),null);
  assert.equal(access.user("kb").id,"b","다른 회원은 그대로다");
  // 새로 한 로그인은 쓸 수 있다.
  access.open("ka2",users.get("a"));
  assert.equal(access.user("ka2").id,"a");
});
test("정지한 계정은 로그인을 쓸 수 없고, 정지를 풀어도 전에 한 로그인은 되살아나지 않는다",()=>{
  const {users,access}=setup(person("a"),person("boss",{role:"admin"})),log=[];
  const change=standing(users,access.cut,(actor,action,target)=>log.push([actor.loginId,action,target]));
  access.open("old",users.get("a"));
  change({id:"a",action:"suspend",reason:"도용 신고"},users.get("boss"));
  assert.equal(users.get("a").blocked.reason,"도용 신고");
  assert.equal(access.user("old"),null);
  // 정지한 동안 번호만 맞춘 로그인 기록이 있어도 쓸 수 없다.
  access.open("during",users.get("a"));
  assert.equal(access.user("during"),null);
  change({login:"a",action:"resume"},users.get("boss"));
  assert.equal(users.get("a").blocked,undefined);
  assert.equal(users.get("a").auth,2,"번호는 내려가지 않는다");
  assert.equal(access.user("old"),null,"풀어도 전에 한 로그인은 쓸 수 없다");
  assert.equal(access.user("during"),null);
  access.open("new",users.get("a"));
  assert.equal(access.user("new").id,"a");
  // 서버를 다시 켠 것처럼 같은 값으로 새로 만들어도 같다.
  const again=gate(users,new Map([["old",{id:"a",expires:Date.now()+1000,auth:0}],["new",{id:"a",expires:Date.now()+1000,auth:2}]]));
  assert.equal(again.user("old"),null);
  assert.equal(again.user("new").id,"a");
  assert.deepEqual(log,[["boss","회원 정지 · 도용 신고","a"],["boss","회원 정지 해제","a"]]);
});
test("비밀번호를 바꾼 화면의 로그인만 이어지고 다른 화면은 끊긴다",()=>{
  const {users,sessions,access}=setup(person("a"));
  access.open("here",users.get("a"));
  access.open("there",users.get("a"));
  access.cut(users.get("a"),"here");
  assert.equal(access.user("here").id,"a");
  assert.equal(access.user("there"),null);
  assert.equal(sessions.get("here").auth,1);
  // 남의 로그인을 이어 줄 수는 없다.
  const two=setup(person("a"),person("b"));
  two.access.open("kb",two.users.get("b"));
  two.access.cut(two.users.get("a"),"kb");
  assert.equal(two.sessions.get("kb").auth,0);
});
test("번호가 없는 예전 로그인, 끝난 로그인, 없는 회원과 가입을 마치지 않은 회원의 로그인은 쓸 수 없다",()=>{
  const {sessions,access}=setup(person("a"),person("p",{status:"review"}));
  sessions.set("mark",{id:"a",expires:Date.now()+1000,mark:"abcd"});
  sessions.set("late",{id:"a",expires:Date.now()-1,auth:0});
  sessions.set("gone",{id:"x",expires:Date.now()+1000,auth:0});
  sessions.set("wait",{id:"p",expires:Date.now()+1000,auth:0});
  sessions.set("good",{id:"a",expires:Date.now()+1000,auth:0});
  for(const key of ["mark","late","gone","wait","none"])assert.equal(access.user(key),null,key);
  assert.equal(access.user("good").id,"a");
});
test("쓸 수 없는 로그인 기록은 다른 저장과 묶지 않고 따로 지운다",async()=>{
  const {users,sessions,removed,access}=setup(person("a"),person("b"));
  access.open("ka",users.get("a"));
  access.open("kb",users.get("b"));
  access.cut(users.get("a"));
  await access.tidy();
  assert.deepEqual(removed,["ka"]);
  assert.deepEqual([...sessions.keys()],["kb"]);
  await access.close("kb");
  assert.deepEqual(removed,["ka","kb"]);
  // 지우지 못하면 기록은 남지만 그 로그인은 여전히 쓸 수 없고, 다른 회원의 로그인에는 영향이 없다.
  const users2=kept("access-users-"+made++),sessions2=kept("access-sessions-"+made++);
  users2.set("a",person("a"));users2.set("b",person("b"));
  const broken=gate(users2,sessions2,async()=>{throw Error("지우지 못함");});
  broken.open("ka",users2.get("a"));
  broken.cut(users2.get("a"));
  await assert.rejects(broken.tidy());
  broken.open("kb",users2.get("b"));
  assert.equal(broken.user("ka"),null);
  assert.equal(broken.user("kb").id,"b");
  // 메모리 모드의 따로 지우기는 값만 뺀다.
  const plain=kept("access-plain-"+made++);
  plain.set("x",1);plain.set("y",2);
  await discard(plain,["x","none"]);
  assert.deepEqual([...plain.keys()],["y"]);
  await discard(plain,()=>["y"]);
  assert.deepEqual([...plain.keys()],[]);
});
test("정리는 지울 차례에 다시 고르고, 변경이 저장 전인 회원의 로그인은 건너뛴다",async()=>{
  const users=kept("access-users-"+made++),sessions=kept("access-sessions-"+made++),removed=[];
  let go,held=new Promise(ok=>go=ok);
  // 저장과 같은 줄에 서는 지우기다. 차례가 올 때까지 기다린 뒤에 고른다.
  const access=gate(users,sessions,async(store,keys)=>{await held;const list=keys();removed.push(...list);for(const key of list)store.forget(key);});
  users.set("a",person("a"));
  const u=users.get("a");
  access.open("ka",u);
  // 정지를 저장하는 중에 정리가 줄을 서고, 저장에 실패해 정지가 되돌아간다.
  u.blocked={at:"t",by:"root",reason:"r"};access.cut(u);
  const first=access.tidy();
  delete u.blocked;u.auth=0;
  go();await first;
  assert.deepEqual(removed,[]);
  assert.equal(access.user("ka").id,"a");
  // 정리 차례에 정지가 아직 저장 전이다. 이 뒤에 저장에 실패할 수 있으므로 지우지 않는다.
  u.blocked={at:"t",by:"root",reason:"r"};access.cut(u);users.dirty.add("a");
  await access.tidy();
  assert.deepEqual(removed,[]);
  assert.equal(access.user("ka"),null,"저장 전이어도 정지한 회원의 로그인은 쓸 수 없다");
  // 저장이 끝난 뒤의 정리가 지운다.
  users.dirty.delete("a");
  await access.tidy();
  assert.deepEqual(removed,["ka"]);
});
test("정지와 권한 변경은 정해진 사람만, 정해진 대상에게만 할 수 있다",()=>{
  const {users,access}=setup(person("m"),person("shop",{role:"partner"}),person("ad",{role:"admin"}),person("ad2",{role:"admin"}),person("top",{role:"root"}),person("new",{status:"pending"}));
  const change=standing(users,access.cut,()=>{}),by=id=>users.get(id);
  assert.throws(()=>change({id:"zzz",action:"suspend",reason:"x"},by("ad")),/찾을 수 없/);
  assert.throws(()=>change({id:"ad",action:"suspend",reason:"x"},by("ad")),/자신의 계정/);
  assert.throws(()=>change({id:"top",action:"suspend",reason:"x"},by("ad")),/최고 관리자는/);
  assert.throws(()=>change({id:"ad2",action:"suspend",reason:"x"},by("ad")),/최고 관리자만/);
  assert.throws(()=>change({id:"m",action:"suspend",reason:"  "},by("ad")),/사유/);
  assert.throws(()=>change({id:"m",action:"resume"},by("ad")),/정지된 계정이 아닙/);
  assert.throws(()=>change({id:"m",action:"role",role:"admin"},by("ad")),/최고 관리자만/);
  assert.throws(()=>change({id:"shop",action:"role",role:"admin"},by("top")),/사이에서만/);
  assert.throws(()=>change({id:"m",action:"role",role:"root"},by("top")),/사이에서만/);
  assert.throws(()=>change({id:"m",action:"role",role:"member"},by("top")),/이미 그 권한/);
  assert.throws(()=>change({id:"new",action:"role",role:"admin"},by("top")),/가입을 마친/);
  assert.throws(()=>change({id:"m",action:"delete"},by("top")),/할 일/);
  assert.equal(by("m").auth,undefined,"거절한 요청은 아무것도 바꾸지 않는다");
  // 관리자는 회원과 사업자를 정지할 수 있고, 최고 관리자는 관리자도 정지하고 권한도 바꾼다.
  assert.deepEqual(change({id:"shop",action:"suspend",reason:"신고"},by("ad")),{id:"shop",loginId:"shop",role:"partner",blocked:true});
  assert.throws(()=>change({id:"shop",action:"suspend",reason:"또"},by("ad")),/이미 정지/);
  assert.equal(change({id:"ad2",action:"suspend",reason:"퇴사"},by("top")).blocked,true);
  access.open("km",by("m"));
  assert.equal(change({id:"m",action:"role",role:"admin"},by("top")).role,"admin");
  assert.equal(access.user("km"),null,"권한이 바뀐 회원은 새로 로그인해야 한다");
  assert.equal(change({login:"m",action:"role",role:"member"},by("top")).role,"member");
  assert.equal(by("m").auth,2);
});
test("인증 번호와 정지 여부는 회원과 같은 저장에 남는다",async()=>{
  const sent=[],c={execute:async(sql,args)=>{sent.push([sql,args]);return [[]];}};
  const before=person("a");
  await members.save(c,"a",{...before,auth:3,blocked:{at:"2026-12-30T00:00:00.000Z",by:"boss",reason:"신고"}},before);
  for(const column of ["account_status","role","password_hash","password_salt"])assert.match(sent[0][0],new RegExp("^UPDATE `member` SET .*"+column+"=\\?"));
  const extra=sent.find(([sql])=>sql.includes("VALUES('member',?,?)"));
  assert.deepEqual(JSON.parse(extra[1][1]),{auth:3,blocked:{at:"2026-12-30T00:00:00.000Z",by:"boss",reason:"신고"}});
  // 정지를 풀면 정지 기록은 빠지고 번호는 남는다.
  sent.length=0;
  await members.save(c,"a",{...before,auth:4},before);
  assert.deepEqual(JSON.parse(sent.find(([sql])=>sql.includes("VALUES('member',?,?)"))[1][1]),{auth:4});
});
test("관리자 비밀번호 변경과 인증 번호 올리기는 한 번에 저장하고, 로그인 기록 지우기에 기대지 않는다",()=>{
  const script=readFileSync(new URL("../scripts/admin-create.js",import.meta.url),"utf8");
  const together=script.slice(script.indexOf("database.transaction(async c=>{"),script.indexOf("  });"));
  assert.match(together,/await c\.execute\("UPDATE `member` SET password_hash=\?,password_salt=\?/);
  assert.match(together,/INSERT INTO app_record\(record_kind,record_key,record_data\) SELECT 'member'/);
  assert.match(together,/JSON_SET\(record_data,'\$\.auth',CAST\(COALESCE\(JSON_EXTRACT\(record_data,'\$\.auth'\),0\) AS UNSIGNED\)\+1\)/);
  assert.doesNotMatch(script,/DELETE/);
  assert.doesNotMatch(script,/pool\.execute\("(UPDATE|DELETE)/);
});
test("운영 기록은 번호만 정렬하고 내용은 번호로 읽는다",async()=>{
  // 내용까지 정렬하면 큰 기록 한 줄이 MySQL의 정렬 메모리를 넘어 서버가 켜지지 않는다.
  const asked=[],row=(audit_id,action)=>({audit_id,action,target_ref:"t"+audit_id,target_type:"app",change_data:{actor:"a"},created_at:new Date(0)});
  const c={query:async(sql,args)=>{
    asked.push(sql);
    return [sql.includes("ORDER BY")?[{id:3},{id:2},{id:1}]:[row(1,"첫째"),row(3,"셋째"),row(2,"둘째")]];
  }};
  assert.deepEqual((await recentAudits(c)).map(x=>x.action),["셋째","둘째","첫째"]);
  assert.equal(asked.length,2);
  assert.match(asked[0],/^SELECT audit_id id FROM audit_log /);
  assert.doesNotMatch(asked[1],/ORDER BY/);
  assert.deepEqual(await recentAudits({query:async()=>[[]]}),[]);
  // 숫자로 정확히 담지 못하는 큰 번호도 첫 조회의 순서를 따른다.
  const big=["9007199254740993","9007199254740992","9007199254740991"];
  const huge={query:async sql=>[sql.includes("ORDER BY")?big.map(id=>({id})):[row(big[1],"둘째"),row(big[2],"셋째"),row(big[0],"첫째")]]};
  assert.deepEqual((await recentAudits(huge)).map(x=>x.action),["첫째","둘째","셋째"]);
});
