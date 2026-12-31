import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {readFileSync} from "node:fs";
import {aiSearch} from "../apps/api/src/modules/assistant/aiSearch.js";
import {createServer} from "node:http";

for(const mode of ["LOCAL","LOCAL empty","production","dist"]){
  test("local roles "+mode,()=>{
    const prod=mode==="production", dist=mode==="dist";
    const script=prod||dist?"":readFileSync("START_LOCAL.bat","utf8");
    if(script)assert.equal(script.match(/--local-accounts/g)?.length,2);
    const env={NODE_ENV:prod?"production":"development",DB_MODE:prod?"mysql":"memory",
      LOCAL_CATALOG:script.match(mode.endsWith("empty")?/"empty" set "LOCAL_CATALOG=(\w+)/:/LOCAL_CATALOG=(\w+)/)?.[1]||"",NODE_TEST_CONTEXT:"isolated"};
    console.log(execFileSync(process.execPath,["tests/local-roles.js","--local-accounts",...(dist?["--dist"]:[])],{env,encoding:"utf8"}));
  });
}

test("server expires a challenge even while OCTOMO is responding",async t=>{
  Object.assign(process.env,{DB_MODE:"memory",OCTOMO_API_KEY:"mock",OCTOMO_WITHIN_MINUTES:"5"});
  const {beginPhone,checkPhone}=await import("../apps/api/src/modules/identity/phone.js");
  let now=Date.now();
  t.mock.method(Date,"now",()=>now);
  const mobileNum="01000000000";
  const p=beginPhone(mobileNum,null,true);
  t.mock.method(globalThis,"fetch",async()=>{now=p.expiresAt;return Response.json({exists:true});});
  const check=()=>checkPhone({challenge:p.challenge,mobileNum},null,()=>{});
  await assert.rejects(check(),{status:403});
  await assert.rejects(check(),{status:403});
  assert.equal(fetch.mock.callCount(),1);
});

test("AI search HTTP, contract, failure and timeout, development logs only",async t=>{
  let status=200;
  const server=createServer(async(req,res)=>{
    assert.equal(req.url,"/api/bge/search");
    assert.equal(req.method,"POST");
    let raw="";
    for await(const chunk of req)raw+=chunk;
    assert.deepEqual(JSON.parse(raw),{query:"private-query",menu:"공방/주조",k:5});
    if(!status)return;
    res.writeHead(status);
    res.end(JSON.stringify({results:[{content_id:2,service_id:"two",score:.9},{content_id:1,service_id:"one",score:.8}]}));
  });
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  const logs=[];
  const logger=t.mock.method(console,"info",(...args)=>logs.push(args));
  Object.assign(process.env,{NODE_ENV:"development",EMBEDDING_API_URL:"http://127.0.0.1:"+server.address().port,EMBEDDING_TIMEOUT_MS:"5000"});
  const run=()=>aiSearch("private-query",{group:"액티비티"});
  try{
    assert.deepEqual((await run()).ids,["two","one"]);
    status=503;assert.equal(await run(),null);
    status=0;process.env.EMBEDDING_TIMEOUT_MS="50";assert.equal(await run(),null);
    assert.deepEqual(logs.map(([,v])=>v.status),[200,503,null]);
    assert.equal(logs[2][1].result,"timeout");
    assert(!JSON.stringify(logs).includes("private-query"));
    process.env.NODE_ENV="production";status=503;await run();
    assert.equal(logger.mock.callCount(),3);
    console.log(logs.map(([,v])=>v));
  }finally{server.close();server.closeAllConnections();}
});

test("local start explains another port, and local accounts keep their number after a restart",async t=>{
  const busy=createServer((q,s)=>s.end());
  await new Promise(ok=>busy.listen(0,"127.0.0.1",ok));t.after(()=>busy.close());
  const port=busy.address().port;
  const run=async()=>{
    const child=spawn(process.execPath,["apps/api/src/server.js","--local-accounts","--auto-port"],
      {env:{PATH:process.env.PATH,DB_MODE:"memory",LOCAL_CATALOG:"demo",PORT:String(port)}});
    try{
      let out="";
      await new Promise((ok,no)=>{child.once("exit",no);child.stdout.on("data",x=>{out+=x;if(out.includes("로컬 테스트 계정"))ok();});});
      const base=out.match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
      const r=await fetch(base+"api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:"test",password:"test123456789"})});
      return {out,base,user:await r.json()};
    }finally{child.kill();}
  };
  const [one,two]=[await run(),await run()];
  assert.ok(!one.base.endsWith(":"+port+"/"));
  assert.match(one.out,new RegExp(port+"번 포트를 이미 쓰고 있어"));
  assert.ok(one.user.id);assert.equal(one.user.id,two.user.id);
});
