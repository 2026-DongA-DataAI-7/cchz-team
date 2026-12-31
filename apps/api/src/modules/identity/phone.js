import { createHmac, randomBytes } from "node:crypto";
import { mode } from "../../infrastructure/db.js";
import { ifUnsaved } from "../../infrastructure/kept.js";

const reject = (message, status=400) => { throw Object.assign(new Error(message),{status}); };
const unavailable = () => reject("인증 서비스를 이용할 수 없어요.",503);
const localSecret = randomBytes(32);
export const demoAllowed = () => mode==="demo" && process.env.NODE_ENV==="test" && process.env.NADEURI_FIXTURE==="1";
export function normalizePhone(raw) {
  const n = typeof raw==="string" ? raw.replace(/[\s-]/g,"").replace(/^\+?820?10/,"010") : "";
  if(!/^010\d{8}$/.test(n)) reject("휴대폰 번호를 확인해 주세요.");
  return n;
}
export function fingerprint(kind,value) {
  const secret=process.env.PHONE_HASH_SECRET?.trim();
  if(!secret && !demoAllowed() && !(mode==="demo" && process.env.NODE_ENV!=="production")) unavailable();
  return createHmac("sha256",secret||localSecret).update(kind+":"+value).digest("hex");
}
export function windowMinutes(raw=process.env.OCTOMO_WITHIN_MINUTES){
  const n=Number(raw);
  return Number.isInteger(n)&&n>0?Math.min(n,60):5;
}
export async function octomo({mobileNum,text,withinMinutes},key,request=fetch){
  try {
    const r=await request("https://api.octoverse.kr/octomo/v1/public/message/exists",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
      headers:{Authorization:"Octomo "+key,Accept:"application/json","Content-Type":"application/json"},
      body:JSON.stringify({mobileNum:normalizePhone(mobileNum),text,withinMinutes:windowMinutes(withinMinutes)})
    });
    if(r.status===429) reject("잠시 후 다시 시도해 주세요.",429);
    if(!r.ok) unavailable();
    const j=await r.json();
    if(typeof j?.exists!=="boolean") unavailable();
    return j.exists;
  } catch(e) {
    if(e.status===429) reject("잠시 후 다시 시도해 주세요.",429);
    unavailable();
  }
}
function provider(local){
  const name=process.env.PHONE_AUTH_PROVIDER||"octomo";
  if(name!=="octomo") unavailable();
  const key=process.env.OCTOMO_API_KEY?.trim();
  if(key) return {name,check:data=>octomo(data,key)};
  if(local&&demoAllowed()) return {name:"demo",check:async()=>true};
  unavailable();
}
const requests=new Map();
const ticket=()=>randomBytes(32).toString("hex");
function expire(){
  for(const [k,v] of requests) if(v.until<=Date.now()) requests.delete(k);
}
setInterval(expire,60000).unref();
function lookup(id,owner,stage){
  expire();
  const v=requests.get(id);
  if(!v||v.owner!==owner||v.stage!==stage) reject("휴대폰 인증을 다시 진행해 주세요.",403);
  return v;
}
// 쓴 인증은 바로 지워 두 번 쓰지 못하게 하고, 회원 정보를 저장하지 못했을 때만 남은 시간 동안 다시 쓰게 한다.
function use(id,v){
  requests.delete(id);
  ifUnsaved(()=>requests.set(id,v));
}
export function beginPhone(raw,owner,local){
  expire();
  if(requests.size>=2000) reject("잠시 후 다시 시도해 주세요.",429);
  const mobileNum=normalizePhone(raw), service=provider(local), withinMinutes=windowMinutes();
  const serverTime=Date.now(),expiresAt=serverTime+withinMinutes*60000;
  const challenge=ticket(), text="NAD-"+randomBytes(8).toString("hex");
  const phoneHash=fingerprint("mobile",mobileNum);
  for(const [key,prior] of requests)
    if(prior.stage==="sent" && prior.phoneHash===phoneHash && prior.owner===owner)requests.delete(key);
  requests.set(challenge,{owner,stage:"sent",service,withinMinutes,text,phoneHash,
    until:expiresAt,attempts:0});
  return {challenge,text,withinMinutes,serverTime,expiresAt,demo:service.name==="demo"};
}
export async function checkPhone({challenge,mobileNum},owner,ensureFree){
  const v=lookup(challenge,owner,"sent"), n=normalizePhone(mobileNum);
  if(v.phoneHash!==fingerprint("mobile",n)||++v.attempts>8) reject("휴대폰 인증을 다시 진행해 주세요.",403);
  if(!await v.service.check({...v,mobileNum:n})) reject("문자가 아직 도착하지 않았어요.",422);
  lookup(challenge,owner,"sent");
  use(challenge,v);
  ensureFree(v.phoneHash,owner);
  const proof=ticket();
  const fields={phoneVerified:true,phoneVerifiedAt:new Date().toISOString(),phoneMasked:"010-****-"+n.slice(-4),
    phoneProvider:v.service.name,phoneHash:v.phoneHash};
  requests.set(proof,{owner,stage:"checked",fields,until:Date.now()+300000});
  return proof;
}
export function consumePhone(proof,owner,ensureFree){
  const v=lookup(proof,owner,"checked");
  use(proof,v);
  ensureFree(v.fields.phoneHash,owner);
  return v.fields;
}
