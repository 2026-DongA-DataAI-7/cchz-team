import {erasePlans,removed} from "./planStore.js";
import {local,store,drop,dropFeed,sendPersonal,enter} from "./ui.js";
export const scope=u=>u?.id||"guest";
export const recentKey=u=>u?"recent:"+u.id:"recent";
// "on-3" with the current number, "off", or null before the visitor has answered. Nothing is recorded until the answer is yes.
// Raise the number here and in the server's activity/preferences.js when the purpose changes. An earlier yes did not cover it, so the question returns.
export const VERSION=3;
const YES="on-"+VERSION;
export const consent=user=>{
  const answer=local("consent:"+scope(user),null);
  return answer===YES||answer==="off"?answer:null;
};
export const allowed=user=>consent(user)===YES;
export const recents=user=>allowed(user)?local(recentKey(user),[]):[];
export const effective=(prefs,user)=>({...prefs,enabled:prefs.enabled===true&&allowed(user)});
export const follow=user=>{enter(scope(user));sendPersonal(()=>allowed(user));};
// seen은 마지막으로 반영한 서버 번호, asks는 그 뒤로 이 브라우저가 보낸 요청, refusal은 서버에 아직 닿지 않은 거절이다.
const syncKey=user=>"consentSync:"+scope(user);
const sync=user=>({seen:"",asks:[],refusal:null,...local(syncKey(user),{})});
const note=(user,change)=>store(syncKey(user),{...sync(user),...change});
// 번호 앞부분이 다르면 서버를 다시 켠 것이라 지금 온 답이 새것이다.
const newer=(a,b)=>{const [x,n]=a.split("."),[y,m]=b.split(".");return x!==y||Number(n)>Number(m);};
export const unsent=user=>sync(user).refusal;
const saw=(user,revision)=>note(user,{seen:revision,asks:[]});
// 보내기 전에 요청 이름을 남긴다. 답이 사라져도 내가 보낸 변경인지 서버가 알 수 있다.
function named(user,change){
  const {asks}=sync(user),ask=Math.random().toString(36).slice(2)+Date.now().toString(36);
  note(user,{asks:[...asks,ask].slice(-20),...change(ask,asks)});
  return ask;
}
export function forget(user){
  drop(recentKey(user));
  for(const name of ["seenAt","searches","searchAt","impressions"])drop(name+":"+scope(user));
  dropFeed();
}
export function decide(user,on){
  store("consent:"+scope(user),on?YES:"off");
  if(on)return;
  // 저장소가 가득 차 거절을 쓰지 못했으면 옛 동의를 지운다.
  if(allowed(user))drop("consent:"+scope(user));
  forget(user);
}
// An account that is off cannot be on in this browser. It said no elsewhere, or it has not been asked yet.
// If this browser said no but the account is on, the refusal never arrived or a yes came later, so it asks again.
export function settle(user,{enabled,answered,revision}){
  const {seen}=sync(user);
  if(revision&&revision!==seen){
    if(!newer(revision,seen))return;
    saw(user,revision);
  }
  const here=consent(user);
  if(here==="off"&&enabled||here===YES&&!answered)unanswer(user);
  else if(here===YES&&!enabled)decide(user,false);
}
export function unanswer(user){drop("consent:"+scope(user));}
// 거절은 서버의 답을 기다리지 않고 이 브라우저에서 먼저 멈춘다. 돌려주는 값은 서버에 함께 보낸다.
export function refuse(user){
  decide(user,false);
  return {ask:named(user,(ask,asks)=>({refusal:{ask,base:sync(user).seen,asks}}))};
}
// 켜기는 누른 순간에 알던 것만 근거로 삼는다. 기다리는 동안 다른 창에서 한 거절은 여기에 들지 않아 서버가 막는다.
export const known=user=>{const {seen:base,asks}=sync(user);return {base,asks};};
export function agree(user,{base,asks}){
  const {refusal}=sync(user);
  return {base,asks,ask:named(user,()=>refusal&&asks.includes(refusal.ask)?{refusal:null}:{})};
}
// 서버의 답은 이미 반영한 번호보다 새것일 때만 쓴다. 닿지 않은 거절이 있으면 켜지 않는다.
export function accept(user,on,revision,ask){
  if(unsent(user)?.ask===ask)note(user,{refusal:null});
  if(on&&unsent(user)||!newer(revision,sync(user).seen))return;
  saw(user,revision);
  decide(user,on);
}
export const forgive=user=>note(user,{refusal:null});
// A withdrawn account leaves no taste record and no travel plan in this browser.
export function forgetAccount(user){
  // 막는 표시를 먼저 남겨야 지우는 사이에 온 답이 기록을 되살리지 못한다.
  const plans=Promise.resolve(erasePlans(user)),names=["consent","hidden","consentSync"];
  forget(user);
  for(const name of names)drop(name+":"+user.id);
  const gone=[recentKey(user),...["seenAt","searches","searchAt","impressions",...names].map(n=>n+":"+user.id)].every(removed);
  return plans.then(done=>done&&gone);
}
