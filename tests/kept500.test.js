// v5.0.0 저장이 실패했을 때 어느 요청에도 성공으로 알리지 않는지 본다. DB는 이 파일 안의 가짜를 쓴다.
import test from "node:test";
import assert from "node:assert/strict";
import {register} from "node:module";
const code=text=>"data:text/javascript,"+encodeURIComponent(text);
const fake=code(`const run=c=>globalThis.fakeWrite(c);
export const db={getConnection:async()=>({release(){}})};
export const transaction=work=>run(work);`);
register(code(`export const resolve=(name,context,next)=>name==="./db.js"&&context.parentURL.endsWith("/kept.js")?{url:${JSON.stringify(fake)},shortCircuit:true}:next(name,context);`));
let down=false,rows=new Map(),gate=null;
globalThis.fakeWrite=async work=>{
  await gate;
  if(down)throw Object.assign(Error("down"),{code:"ER_TEST"});
  return work({});
};
console.error=()=>{};
const k=await import("../apps/api/src/infrastructure/kept.js");
const store=k.kept("probe",{table:{load:async()=>[["a",{n:1}]],save:async(c,id,x)=>rows.set(id,x),remove:async(c,id)=>rows.delete(id)}});
await k.restore();
const answer=()=>k.settle().then(()=>200,e=>e.status);
const change=n=>{store.get("a").n=n;store.touch("a");};
test("기다리는 사이 도는 저장이 실패하면 값을 고친 요청도 실패로 답한다",async()=>{
  const told=await k.request(async()=>{
    change(2);
    down=true;
    await k.commit().catch(()=>{});
    down=false;
    return answer();
  });
  assert.equal(told,503);
  assert.equal(store.get("a").n,1);
});
test("저장하는 동안 같은 값을 고친 요청도 실패로 답하고, 그 뒤 요청은 저장된다",async()=>{
  let open;
  gate=new Promise(r=>open=r);
  down=true;
  const first=k.request(()=>{change(3);return answer();});
  await new Promise(r=>setImmediate(r));
  const second=k.request(async()=>{
    change(4);
    open();
    await assert.rejects(first.then(s=>{if(s===503)throw Error("503");}),/503/);
    down=false;gate=null;
    // 요청과 관계없이 도는 저장이 먼저 표시를 지운다.
    await k.commit().catch(()=>{});
    return answer();
  });
  assert.equal(await second,503);
  assert.equal(store.get("a").n,1);
  assert.equal(await k.request(()=>{change(5);return answer();}),200);
  assert.deepEqual(rows.get("a"),{n:5});
});
test("저장하지 못했을 때만 쓴 인증을 돌려놓는다",async()=>{
  const back=[],ask=()=>k.request(()=>{change(6+back.length);k.ifUnsaved(()=>back.push(1));return answer();});
  down=true;
  assert.equal(await ask(),503);
  assert.equal(back.length,1);
  down=false;
  assert.equal(await ask(),200);
  assert.equal(back.length,1);
});
test("고친 것이 없는 요청은 앞의 실패와 관계없이 답한다",async()=>{
  assert.equal(await k.request(answer),200);
});
