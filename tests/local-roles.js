// Isolated child process. No external database, provider or saved credentials.
import assert from "node:assert/strict";
const prod=process.env.NODE_ENV==="production";
const identity=await import("../apps/api/src/modules/identity/index.js");
const profiles=[["test","member","web"],["testshop","partner","partner"],
  ["testadmin","admin","admin"],["showmethemoney","root","admin"]];
const password="test"+"123456789";
if(prod||process.argv.includes("--dist")){
  assert.equal(identity.localAccounts,false);
  for(const [id,,area] of profiles){
    assert.throws(()=>identity.check(id),{status:409});
    await assert.rejects(identity.login({id,area,password},{execute(){assert.fail("Unexpected SQL");}}),{status:401});
  }
  console.log("4 test logins rejected, no seed");
}else{
  const {createServer}=await import("../apps/api/src/server.js");
  const {snapshot}=await import("../apps/api/src/infrastructure/snapshot.js");
  assert(identity.localAccounts);
  assert.equal(snapshot().items.length,process.env.LOCAL_CATALOG==="demo"?15:0);
  const server=createServer();
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  const base="http://127.0.0.1:"+server.address().port;
  const post=(path,data)=>fetch(base+"/api/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  try{
    assert.equal((await fetch(base+"/api/me",{headers:{"X-Forwarded-For":"127.0.0.1"}})).status,403);
    assert.equal((await post("phone/start",{mobileNum:"01000000000"})).status,503);
    for(const [id,role,area] of profiles){
      const login=await post("login",{id,password,area});
      assert.equal(login.status,200);
      const user=await login.json();
      assert.equal(user.role,role);
      assert.equal(user.status,"active");
      const headers={cookie:login.headers.get("set-cookie").split(";")[0]};
      for(const section of ["partner","admin"]){
        const allowed=section===area;
        const page=await (await fetch(base+"/"+section,{headers})).text();
        assert(page.includes(allowed?"/"+section+"/main.js":"/src/app/access.js"));
        for(const route of ["/"+section+"/main.js",section==="admin"?"/api/admin/banners":"/api/partner/overview"]){
          const res=await fetch(base+route,{headers});
          assert.equal(res.status,allowed?200:403,role+" "+route);
          if(allowed&&route.endsWith("overview"))assert.equal((await res.json()).live,undefined);
        }
      }
      console.log(role,"login, private pages & API permissions OK");
    }
  }finally{server.close();}
}
