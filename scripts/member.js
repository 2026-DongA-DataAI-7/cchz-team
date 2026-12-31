// 회원을 정지하거나 정지를 풀고, 관리자 권한을 주거나 거둔다.
// 켜져 있는 서버에 관리자로 로그인해 관리자 화면과 같은 기능을 쓴다. DB를 직접 고치지 않으므로 서버가 켜져 있어야 한다.
//   npm run member -- suspend 아이디 사유     회원을 정지하고 그 회원의 로그인을 모두 끊는다.
//   npm run member -- resume 아이디           정지를 푼다. 전에 한 로그인은 되살아나지 않는다.
//   npm run member -- role 아이디 admin       관리자로 지정한다(member는 해제). 최고 관리자만 할 수 있다.
// 서버가 다른 포트에 켜져 있으면 끝에 --port=번호를 붙인다.
import {ask} from "./ask.js";
const stop=message=>{console.error(message);process.exit(1);};
const args=process.argv.slice(2),port=args.find(x=>x.startsWith("--port="))?.slice(7)||process.env.PORT||8765;
const [action,login,...rest]=args.filter(x=>!x.startsWith("--port="));
const done={suspend:"정지했습니다. 그 회원의 로그인은 모두 끊겼습니다.",resume:"정지를 풀었습니다. 전에 한 로그인은 쓸 수 없으니 새로 로그인해야 합니다.",role:"권한을 바꿨습니다. 그 회원은 새로 로그인해야 합니다."};
if(!done[action]||!login||action==="suspend"&&!rest.join(" ").trim()||action==="role"&&!["admin","member"].includes(rest[0]))
  stop("사용법\n  npm run member -- suspend 아이디 사유\n  npm run member -- resume 아이디\n  npm run member -- role 아이디 admin|member");
const base="http://127.0.0.1:"+Number(port)+"/api/";
async function call(path,body,cookie=""){
  let r;
  try{r=await fetch(base+path,{method:"POST",headers:{"Content-Type":"application/json",...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});}
  catch{stop("서버에 닿지 못했습니다. 서버를 켠 뒤 다시 실행하세요. 포트가 "+Number(port)+"이 아니면 --port=번호를 붙이세요.");}
  const value=await r.json().catch(()=>({}));
  return {ok:r.ok,value,cookie:r.headers.getSetCookie().map(x=>x.split(";")[0]).join("; ")};
}
const id=(await ask("관리자 아이디: ",false)).trim(),password=await ask("비밀번호(입력해도 보이지 않음): ");
const entered=await call("login",{id,password,area:"admin"});
if(!entered.ok)stop("관리자로 로그인하지 못했습니다. "+(entered.value.error||""));
const result=await call("admin/member",{login,action,reason:rest.join(" ").trim(),role:rest[0]},entered.cookie);
await call("logout",{},entered.cookie);
if(!result.ok)stop("바꾸지 못했습니다. "+(result.value.error||""));
console.log(login+": "+done[action]);
process.exit(0);
