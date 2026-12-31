// B안: 자연어 질문은 AI 검색을 먼저 쓰고, 공개된 곳과 사용자의 조건만 지킨다.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {apply,confirmCsv,csv,readPatch} from "../scripts/enrich.js";
import {save,publish} from "../apps/api/src/modules/partners/listings.js";
import {search} from "../apps/api/src/modules/search/index.js";
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {available}=await import("../apps/web/src/shared/vectors.js");
const places=(await catalogue()).filter(available),q="조용히 쉬고 싶은 날 가 볼 만한 곳";
let reply,asked;
globalThis.fetch=async(url,o)=>{asked=JSON.parse(o.body);return reply();};
const gives=ids=>()=>({ok:true,status:200,json:async()=>({results:ids.map((id,i)=>({content_id:i+1,service_id:id,score:1-i/10}))})});
async function ask(input={},text=q){
  asked=null;
  process.env.EMBEDDING_API_URL="http://ai.test";
  const out=[];
  await answer(text,new AbortController().signal,x=>out.push(x),"ko",input);
  return {ids:out.find(x=>x.type==="resources").items.map(p=>p.id),mode:out.at(-1).mode};
}
const [a,b]=places,far=places.find(p=>p.region!==a.region);
test("AI가 고른 순서로 먼저 보여 주고 공개되지 않은 곳과 숨긴 곳은 뺀다",async()=>{
  reply=gives([b.id,"not-public",a.id]);
  assert.deepEqual((await ask()).ids.slice(0,2),[b.id,a.id]);
  assert.deepEqual(asked,{query:q,k:5});
  const hidden=await ask({hidden:[b.id]});
  assert.equal(hidden.ids[0],a.id);
  assert.ok(!hidden.ids.includes(b.id));
  assert.equal(hidden.mode,"embedding");
});
test("고른 지역과 분류를 벗어난 결과는 쓰지 않는다",async()=>{
  reply=gives([far.id,a.id]);
  const {ids}=await ask({region:a.region});
  assert.equal(ids[0],a.id);
  assert.ok(!ids.includes(far.id));
  await ask({category:"액티비티"});
  assert.equal(asked.menu,"공방/주조");
});
test("분류를 고르지 않아도 질문에서 말한 분류를 벗어난 결과는 쓰지 않고, 그 메뉴로 묻는다",async()=>{
  const {parentOf}=await import("../apps/web/src/shared/categories.js");
  const food=places.find(p=>parentOf(p.group)==="음식"),text="공방 추천해 줘";
  reply=()=>{throw Error("꺼짐");};
  const usual=await ask({},text);
  assert.ok(usual.ids.length&&!usual.ids.includes(food.id));
  // AI가 음식점을 주어도 공방을 물은 답에는 넣지 않는다.
  reply=gives([food.id]);
  assert.deepEqual(await ask({},text),{...usual,mode:"fallback"});
  assert.deepEqual(asked,{query:text,menu:"공방/주조",k:30});
  // 분류를 말하지 않은 질문은 메뉴 없이 묻고, AI가 준 곳을 앞에 둔다.
  assert.equal((await ask()).ids[0],food.id);
  assert.equal(asked.menu,undefined);
});
test("태그, 내 주변, 취향 질문은 기존 검색이 답한다",async()=>{
  reply=gives([a.id]);
  for(const [input,text] of [[{tags:["도자기"]}],[{nearby:{origin:{lat:37,lng:127},km:50}}],[{},"내 취향에 맞는 곳 추천해 줘"]]){
    assert.equal((await ask(input,text)).mode,"fallback");
    assert.equal(asked,null);
  }
});
test("전통놀이를 물으면 AI에 묻고 전통놀이만 쓴다",async()=>{
  // 전통놀이 장소는 시연 자료에 없어 여기서만 하나 올린다.
  const play=save({id:"play504"},{name:"윷놀이 마당",category:"전통놀이",subcategory:"전통놀이",address:"서울특별시 종로구",description:"확인용 장소입니다.",submit:true});
  publish({id:"r504"},{owner:"play504",review:play.reviewId,approve:true});
  const craft=places.find(p=>p.group==="액티비티"&&p.category==="공방");
  reply=gives([craft.id,play.id]);
  for(const [input,text] of [[{},"전통놀이 할 수 있는 곳"],[{},"아이와 전통 놀이 하고 싶어"],[{category:"전통놀이"},"아이와 놀 수 있는 곳"]]){
    const {ids,mode}=await ask(input,text);
    assert.equal(mode,"embedding",text);
    assert.deepEqual(ids,[play.id],text);
    // 메뉴보다 좁은 분류라 거른 뒤에도 남도록 넉넉히 받는다.
    assert.deepEqual([asked.menu,asked.k],["공방/주조",30]);
  }
  // 검색창은 이 말을 분류로 읽지 않는다. 놀이를 할 수 있는 다른 분류의 장소도 나와야 한다.
  assert.equal((await search({q:"전통놀이 체험"})).conditions.category,"전체");
});
test("AI 자료에 없는 축제/공연은 기존 검색이 답한다",async()=>{
  reply=gives([a.id]);
  for(const [input,text] of [[{category:"축제/공연"}],[{},"이번 주말 축제 추천해 줘"],[{},"전통 공연 볼 수 있는 곳"],[{},"festival this weekend"]]){
    assert.equal((await ask(input,text)).mode,"fallback");
    assert.equal(asked,null,text||input.category);
  }
  // 메뉴 이름은 AI 서버와 정한 값이다. 전체일 때는 보내지 않는다.
  for(const [category,menu] of Object.entries({전체:undefined,관광지:"관광지",액티비티:"공방/주조",공방:"공방/주조",전통놀이:"공방/주조",숙소:"숙소",음식:"음식",스토어:"스토어"})){
    await ask({category});
    assert.equal(asked.menu,menu,category);
  }
});
test("오류, 시간 초과, 쓸 수 없는 답이면 기존 검색과 결과가 같다",async()=>{
  const text="경주 도자기";
  reply=()=>{throw Error("꺼짐");};
  const usual=await ask({},text);
  assert.ok(usual.ids.length);
  for(const bad of [()=>({ok:false,status:500}),()=>({ok:true,status:200,json:async()=>({ids:[]})}),()=>{throw Object.assign(Error("늦음"),{name:"TimeoutError"});},gives(["none"]),gives([])]){
    reply=bad;
    assert.deepEqual(await ask({},text),{...usual,mode:"fallback"});
  }
});
test("패치 CSV는 따옴표 안의 쉼표와 줄바꿈을 지킨다",()=>{
  assert.deepEqual(csv('\uFEFFa,b\r\n1,"가, ""나""\n다"\r\n2,\r\n'),[{a:"1",b:'가, "나"\n다'},{a:"2",b:""}]);
});
test("confirm_template.csv는 정한 열과 순서를 지키고 승인을 비워 둔다",()=>{
  assert.equal(confirmCsv([{content_id:"7",service_id:"s7",image_ref:"assets/demo/7.webp",sha256:"ab",image_source:"가, 나",rights:"사용권 미확인"}],[{id:99,place:7,ref:"assets/demo/7.webp"}]),
    'content_id,service_id,image_id,image_ref,sha256,approved,image_source,rights\n7,s7,99,assets/demo/7.webp,ab,,"가, 나",사용권 미확인\n');
});
test("보강 패치는 번호, 이름, 기존 설명, 사진이 모두 맞을 때만 넣는다",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"patch-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,"assets/demo"),{recursive:true});
  const photo=Buffer.from("사진"),hash=createHash("sha256").update(photo).digest("hex");
  writeFileSync(join(dir,"assets/demo/7.webp"),photo);
  writeFileSync(join(dir,"01_설명.csv"),"content_id,service_id,content_name,original_description,updated_description\n7,s7,이름,옛 설명,새 문장. 옛 설명\n");
  writeFileSync(join(dir,"05_사진.csv"),"content_id,service_id,content_name,file_path,sha256\n7,s7,이름,assets/demo/7.webp,"+hash+"\n");
  const photos=(ref,reference)=>writeFileSync(join(dir,"06_등록.csv"),"content_id,image_ref,image_source,rights,is_reference,sort_order\n7,"+ref+",제공,사용권 미확인,"+reference+",1\n");
  photos("assets/demo/7.webp",0);assert.throws(()=>readPatch(dir),/참고 사진으로만/);
  photos("assets/../7.webp",1);assert.throws(()=>readPatch(dir),/경로/);
  photos("assets/demo/7.webp",1);
  const patch=readPatch(dir);
  // 사진을 등록하는 조건(출처, 사용권, 참고 여부, 순서)이 바뀌면 확인 번호도 바뀐다.
  const code=(source,rights,reference,order)=>{
    writeFileSync(join(dir,"06_등록.csv"),"content_id,image_ref,image_source,rights,is_reference,sort_order\n7,assets/demo/7.webp,"+source+","+rights+","+reference+","+order+"\n");
    return readPatch(dir).code;
  };
  assert.equal(code("제공","사용권 미확인",1,1),patch.code);
  assert.equal(new Set([patch.code,code("다른 출처","사용권 미확인",1,1),code("제공","확인함",1,1),code("제공","확인함",0,1),code("제공","사용권 미확인",1,2)]).size,5);
  photos("assets/demo/7.webp",1);
  const run=async(row,images=[])=>{
    const done=[];
    const c={query:async(sql,args)=>{
      if(sql.includes("FROM content_image"))return [images];
      if(sql.startsWith("SELECT"))return [[row]];
      done.push(sql.split(/[ (]/)[0]);
      if(sql.startsWith("UPDATE"))row.description=args[0];
      if(sql.includes("content_image("))images.push({id:99,place:args[0],ref:args[1]});
      return [{}];
    }};
    const result=await apply(work=>work(c),patch).catch(e=>e.message);
    return [result,done];
  };
  const row=x=>({id:7,place:"s7",name:"이름",description:"옛 설명",...x});
  for(const bad of [{id:8},{name:"다른 이름"},{description:"누가 고친 설명"}])
    assert.deepEqual(await run(row(bad)),["DB와 다른 곳이 있어 하나도 바꾸지 않았습니다.",[]]);
  assert.deepEqual((await run(row(),[{id:1,place:7,ref:"다른 사진"}]))[1],[]);
  const [ok,did]=await run(row());
  assert.deepEqual([ok.write,ok.add,did],[1,1,["UPDATE","INSERT","INSERT"]]);
  const [again,none]=await run(row({description:"새 문장. 옛 설명"}),[{id:99,place:7,ref:"assets/demo/7.webp"}]);
  assert.deepEqual([again.write,again.add,none],[0,0,[]]);
});
