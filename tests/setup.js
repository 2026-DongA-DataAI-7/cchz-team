import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, scryptSync } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "nadeuri-identity-"));
process.env.ADMIN_CREDENTIAL_FILE = join(dir, "hash.json");
const salt = randomUUID();
export const account = {
  area: "admin",
  id: "showmethemoney",
  password: randomUUID(),
};
writeFileSync(
  process.env.ADMIN_CREDENTIAL_FILE,
  JSON.stringify({
    salt,
    hash: scryptSync(account.password, salt, 64).toString("hex"),
  }),
);
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
export const verifyBody = (result, password) => ({
  password,
  token: result.devLink.split("#verify=")[1],
});

// Exercise the same two-step local phone protocol as the signup form.
let serial=0;
export async function signupBody(base,body){
  const mobileNum="010"+String(++serial).padStart(8,"0");
  const post=async (path,data)=>(await fetch(base+"phone/"+path,{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify(data)})).json();
  const {challenge,demo}=await post("start",{mobileNum});
  if(!demo)throw Error("Expected local phone provider");
  const {proof}=await post("check",{mobileNum,challenge});
  return {...body,phoneProof:proof};
}
// A new member has agreed to nothing, so tests that need records answer the question first.
export async function agree(owner){
  const {consented,saveConsent,preferences,CONSENT_VERSION}=await import("../apps/api/src/modules/activity/preferences.js");
  if(!consented(owner))await saveConsent(owner,{enabled:true,version:CONSENT_VERSION,base:(await preferences(owner)).revision});
}
// Activity is recorded only inside a consenting request of the same owner.
export async function record(owner,id,action){
  const {personal,outcome}=await import("../apps/api/src/modules/recommend/observations.js");
  await agree(owner);
  return personal.run({on:true,owner:()=>owner},()=>outcome(owner,id,action));
}
