// 요청 본문을 보내는 사이에 권한을 잃은 관리자의 요청은 실행하지 않는다. 실제 메모리 서버에 본문을 나눠 보낸다.
import "./fixture-env.js";
import {account,signupBody,verifyBody} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {createServer} from "../apps/api/src/server.js";

test("본문을 보내는 사이에 정지되거나 권한이 해제된 관리자의 회원 정지 요청은 거절한다",async t=>{
  const server=createServer();
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  t.after(()=>server.close());
  const port=server.address().port,base="http://127.0.0.1:"+port+"/api/";
  const call=async(path,body,cookie="",status=200)=>{
    const r=await fetch(base+path,{method:body?"POST":"GET",headers:{cookie,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined}),data=await r.json();
    assert.equal(r.status,status,path+" "+(data.error||""));
    return {...data,c:r.headers.get("set-cookie")?.split(";")[0]};
  };
  const join=async id=>{
    const u={id,password:"safeTest123",nickname:id,email:id+"@example.test",terms:true,privacy:true};
    await call("verify",verifyBody(await call("register",await signupBody(base,u),"",201),u.password));
  };
  const root=(await call("login",account)).c;
  await join("staff500");await join("guest500");
  const blocked=async()=>!!(await call("admin/overview",null,root)).members.find(x=>x.loginId==="guest500").blocked;
  const promote=async()=>{
    await call("admin/member",{login:"staff500",action:"role",role:"admin"},root);
    return (await call("login",{area:"admin",id:"staff500",password:"safeTest123"})).c;
  };
  // 관리자가 회원 정지 요청의 본문을 반만 보낸다. 서버가 요청을 받기 시작한 뒤에 between을 하고 나머지를 보낸다.
  const pending=(cookie,between)=>new Promise((done,fail)=>{
    const body=JSON.stringify({login:"guest500",action:"suspend",reason:"대기하던 요청"}),socket=net.connect(port,"127.0.0.1");
    let got="";
    socket.on("data",x=>got+=x).on("error",fail).on("close",()=>done(Number(got.split(" ")[1])));
    server.once("request",async()=>{
      try{
        await new Promise(ok=>setTimeout(ok,50));
        await between();
        socket.write(body.slice(10));
      }catch(e){socket.destroy();fail(e);}
    });
    socket.write("POST /api/admin/member HTTP/1.1\r\nHost: 127.0.0.1:"+port+"\r\nContent-Type: application/json\r\nCookie: "+cookie+"\r\nConnection: close\r\nContent-Length: "+Buffer.byteLength(body)+"\r\n\r\n"+body.slice(0,10));
  });
  // 대조: 그 사이에 아무 일도 없으면 나눠 보낸 요청도 실행된다.
  let staff=await promote();
  assert.equal(await pending(staff,async()=>{}),200);
  assert.equal(await blocked(),true);
  await call("admin/member",{login:"guest500",action:"resume"},root);
  const guest=(await call("login",{id:"guest500",password:"safeTest123"})).c;
  // 그 사이에 관리자 권한을 해제한다.
  assert.equal(await pending(staff,()=>call("admin/member",{login:"staff500",action:"role",role:"member"},root)),401);
  assert.equal(await blocked(),false);
  // 그 사이에 관리자를 정지한다.
  staff=await promote();
  assert.equal(await pending(staff,()=>call("admin/member",{login:"staff500",action:"suspend",reason:"퇴사"},root)),401);
  assert.equal(await blocked(),false);
  assert.equal((await call("me",null,guest)).user.loginId,"guest500","대상 회원의 로그인은 그대로다");
});
