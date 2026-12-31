import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {dirname,join} from "node:path";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
process.env.TAG_STORE_PATH=join(dirname(process.env.ADMIN_CREDENTIAL_FILE),"tags.json");
const base="../apps/api/src/modules/";
const T=await import(base+"tags/index.js");
const {published}=await import(base+"partners/listings.js");
const {search}=await import(base+"search/index.js");
const {revise,overlay}=await import(base+"content/quality.js");
const {details,images}=await import(base+"content/fields.js");

test("regional exclusions remove unnamed locations before region selection and ranking",async()=>{
  const rows=[["경상북도 경주시 중앙로","경북"],["전북특별자치도 전주시 완산구","전주"]];
  try{
    rows.forEach(([address,region],i)=>published.set("p"+i,{id:"local-test"+i,address,region,name:"종이공방",category:"공방",tags:["한지"],description:"한지",products:[]}));
    const normal=await search({q:"한지"});
    assert.ok(normal.results.some(x=>x.id==="local-test0"));
    for(const q of ["경주 말고 한지","경주를 빼고 한지","경주 제외 한지","경주 말고 전주 한지"]){
      const {conditions:c,results}=await search({q});
      assert.deepEqual(c.exclusions,["경주"]);
      assert.equal(c.needsConfirmation,false);
      assert.equal(c.region,q.includes("전주")?"전주":"전체");
      assert.ok(results.some(x=>x.id==="local-test1"));
      assert.ok(results.every(x=>x.id!=="local-test0"&&x.region!=="경주"&&!x.regionKeys.includes("경주")));
    }
  }finally{published.delete("p0");published.delete("p1");T.invalidate();}
});

test("null vectors, replaceable aliases, inactive assignments and MySQL mode restart",()=>{
  assert.ok(T.currentVectors([{id:"local-null",description:null,tags:["한지"]}]).vectors);
  const change=(b,p)=>T.change({revision:T.tagRevision(),...b},p);
  const name="종이실험실";
  change({name,action:"save",aliases:["종이연구소"]});
  const id=T.knownTag(name).id;
  const save={name,id,action:"save"};
  for(const aliases of [null,{},1,"문자",[42]])assert.throws(()=>change({...save,aliases}),{status:400});
  change(save);
  assert.equal(T.activeTag("종이연구소"),name);
  change({...save,aliases:[]});
  assert.equal(T.activeTag("종이연구소"),null);
  change({...save,name:"종이연구원",aliases:["종이집"]});
  assert.equal(T.activeTag(name),"종이연구원");
  const code='import {activeTag} from "./apps/api/src/modules/tags/index.js"; if(activeTag("종이집")!=="종이연구원")process.exit(1)';
  execFileSync(process.execPath,["--input-type=module","-e",code],{env:{...process.env,DB_MODE:"mysql"}});
  change({action:"toggle",id,active:false});
  const place={id:"sample"};
  assert.throws(()=>change({action:"assign",id,placeId:place.id,on:true},place),{status:409});
  change({action:"assign",id,placeId:place.id,on:false},place);
});

test("calendar dates, omitted suspension, SQL operation mapping, missing row and local edits",async()=>{
  const actor={id:"op",loginId:"op"},p={id:"calendar",suspended:true},b={name:"공방",description:"한지",address:"서울",operation:"휴업",reason:"검증"};
  const calls=[];
  const pool={execute:async(sql,args)=>{assert.match(sql,/publication_status=.*operating_status=.*service_id=/);calls.push(args);return [{affectedRows:1}]}};
  await assert.rejects(revise(actor,p,{...b,checked:"2026-02-30"},pool),{status:400});
  assert.equal(calls.length,0);
  await revise(actor,p,{...b,checked:"2024-02-29"},pool);
  assert.equal(overlay(p).suspended,true);
  assert.deepEqual(calls[0],["suspended","temporary_closed",p.id]);
  for(const [operation,status] of [["폐업","closed"],["미확인","unknown"],["정상 영업","open"]]){
    await revise(actor,p,{...b,operation,checked:"",suspended:false},pool);
    assert.deepEqual(calls.at(-1),["public",status,p.id]);
  }
  await assert.rejects(revise(actor,{id:"absent"},b,{execute:async()=>[{affectedRows:0}]}),{status:404});
  assert.equal(overlay({id:"absent"}).name,undefined);
  await revise(actor,{...p,partnerProvided:true},b,pool);
  assert.equal(calls.length,4);
});

test("default 5 photos, listing 20, reject 21",()=>{
  const photo="data:image/jpeg;base64,"+readFileSync("apps/web/public/assets/craft.jpg").toString("base64");
  const photos=Array(20).fill(photo);
  assert.equal(details({photos}).photos.length,20);
  assert.throws(()=>details({photos:[...photos,photo]}),{status:400});
  assert.throws(()=>images(photos.slice(0,6)),{status:400});
  assert.equal(images(photos.slice(0,5)).length,5);
});

test("zero price listing import stays pending",async()=>{
  const {products,importProducts}=await import(base+"order/catalog.js");
  const place={id:"local-zero",products:[{type:"상품",title:"부채",price:0}]};
  importProducts("seller",place);
  assert.equal(products.get(place.products[0].storeId).state,"pending");
});

test("password, role or status changes take effect on sessions that are already open",async()=>{
  const {login,user,role}=await import(base+"identity/index.js");
  const {members}=await import("../apps/api/src/infrastructure/tables/members.js");
  const {scryptSync}=await import("node:crypto");
  const salt="test",hash=scryptSync("sample-test-password",salt,64).toString("hex");
  // DB의 줄을 읽은 회원에는 저장된 비밀번호와 상태가 그대로 있다.
  const row={member_id:1,service_id:"legacy-477",login_id:"cache477",password_hash:hash,password_salt:salt,nickname:"이름",role:"member",account_status:"active",created_at:new Date()};
  const [[key,member]]=await members.load({query:async sql=>[sql.includes("FROM `member` WHERE")?[row]:[]]});
  assert.deepEqual([key,member.loginId,member.hash,member.status,member.role],["legacy-477","cache477",hash,"active","member"]);
  await assert.rejects(login({id:"cache477",password:"sample-test-password"}),{status:401});
  assert.equal(user({headers:{cookie:"nadeuri_session=unknown"}}),null);
  assert.throws(()=>role({headers:{}},"admin"));
});

test("administrators can retrieve suspended or temporarily closed SQL content for restoration",async()=>{
  const {catalogueRows}=await import("../apps/api/src/infrastructure/db.js");
  let sql;
  const pool={query:async q=>{sql=q;return [[{id:"managed",suspended:1,operation:"휴업"}]];}};
  await catalogueRows(false,pool);
  assert.match(sql,/FROM public_recommendable_content p/);
  const [row]=await catalogueRows(true,pool);
  assert.match(sql,/FROM content p/);
  assert.match(sql,/publication_status IN \('public','suspended'\)/);
  assert.match(sql,/WHEN 'temporary_closed' THEN '휴업'/);
  assert.equal(row.suspended,true);
});
