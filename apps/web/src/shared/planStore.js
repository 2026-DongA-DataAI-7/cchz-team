import {local,store,drop} from "./ui.js";
import {marksOf,ordered,sameMarks} from "./planMerge.js";
// 회원 한 명의 일정과 저장한 일정 목록을 고치는 곳은 모두 이 파일을 거친다.
export const planKey=user=>"journey-"+(user?.id||"guest");
export const savedKey=key=>key+"-saved";
// 서버와 마지막으로 맞춘 번호를 적는 자리.
export const syncKey=key=>key+"-sync";
// 일정을 고친 뒤에 부를 함수. 서버에 보내는 일은 planCloud.js가 맡는다.
const watchers=new Set();
export const onPlanSaved=work=>{watchers.add(work);return ()=>watchers.delete(work);};
const revision=plan=>Number.isInteger(plan?.revision)&&plan.revision>0?plan.revision:0;
// 4.9.6까지의 일정에는 번호가 없다. 0번으로 읽는다.
export const stamp=plan=>revision(plan)+"@"+(plan?.updatedAt||"");
const FULL="저장 공간을 확인해 주세요.";
function put(key,value){
  store(key,value);
  if(JSON.stringify(local(key,null))!==JSON.stringify(value))throw Error(FULL);
}
const told=key=>{for(const work of watchers)work(key);};
// 여러 창이 같은 일정을 동시에 쓰지 않게 한다. 잠금이 없는 브라우저는 번호 비교만 한다.
// work는 바로 끝나는 읽기, 비교, 쓰기만 한다. 확인 창은 잠금 밖에서 띄운다.
function locked(key,work){
  const locks=globalThis.navigator?.locks;
  return locks?.request?locks.request("nadeuri-v1:"+key,work):work();
}
// 탈퇴한 회원의 일정 이름. 열려 있던 다른 창이 일정을 다시 만들지 못하게 남긴다. 일정 내용은 없다.
export const CLOSED="closedPlans";
const closedPlans=()=>local(CLOSED,[]);
export const isClosed=key=>closedPlans().includes(key);
const close=key=>{if(!isClosed(key))store(CLOSED,[key,...closedPlans()].slice(0,50));};
export function exclusive(key,work){
  return locked(key,()=>{
    if(isClosed(key))throw Error("탈퇴한 계정이라 일정을 저장할 수 없어요.");
    return work();
  });
}
// 먼저 막고 지운다. 막는 표시를 남겼으면 true다. 잠금을 기다리던 저장은 삭제 뒤에 차례가 와도 거절된다.
export const removed=key=>{try{return localStorage.getItem("nadeuri-v1:"+key)===null;}catch{return false;}};
export function erasePlans(user){
  const key=planKey(user);
  close(key);
  return locked(key,()=>{
    drop(key);
    drop(savedKey(key));
    drop(syncKey(key));
    // 저장 공간이 차서 앞에서 남기지 못했으면 비운 자리에 다시 남긴다.
    close(key);
    return isClosed(key)&&removed(key)&&removed(savedKey(key));
  });
}
// 로그인에 성공하면 다시 쓸 수 있다. 시연 계정은 서버를 다시 켜면 같은 번호로 돌아온다.
export function allowPlans(user){
  if(user&&isClosed(planKey(user)))store(CLOSED,closedPlans().filter(key=>key!==planKey(user)));
}
const content=({day,revision,updatedAt,...plan})=>ordered(plan);
// 잠금 안에서 부른다. base는 이 창이 마지막으로 읽은 번호다. ok가 false면 plan은 다른 창이 저장한 일정이다.
export function commit(key,plan,base){
  const now=local(key,null);
  // 보고 있는 날짜만 바꾼 것은 수정으로 세지 않는다.
  if(now&&content(plan)===content(now)){
    const same={...now,day:plan.day};
    if(now.day!==plan.day)put(key,same);
    return {ok:true,plan:same};
  }
  if(stamp(now)!==base)return {ok:false,plan:now};
  const saved={...plan,revision:revision(now)+1,updatedAt:new Date().toISOString()};
  put(key,saved);
  told(key);
  return {ok:true,plan:saved};
}
// make가 최신 일정으로 새 일정을 만든다. 그사이 다른 창이 고쳤으면 최신 일정으로 다시 만든다.
export async function replacePlan(key,make){
  for(;;){
    const old=local(key,null),plan=await make(old);
    if(!plan)return false;
    if((await exclusive(key,()=>commit(key,plan,stamp(old)))).ok)return true;
  }
}
// 목록은 항상 최신 목록에서 고친다. 창이 들고 있던 옛 목록으로 덮지 않는다.
export function updateSaved(key,change){
  return exclusive(key,()=>{
    const rows=change(local(savedKey(key),[]));
    if(rows){put(savedKey(key),rows);told(key);}
    return rows;
  });
}
// 충돌에서 쓰지 않기로 한 일정을 저장한 일정에 남긴다. 잠금 안에서 부른다.
function keepAside(key,plan,label){
  if(!plan?.days?.flat().length)return;
  const {revision,updatedAt,...rest}=plan,rows=local(savedKey(key),[]),at=new Date();
  const base=label+" "+[at.getMonth()+1,at.getDate()].map(n=>String(n).padStart(2,"0")).join("/")+" "+at.toTimeString().slice(0,8);
  let name=base;
  for(let i=2;rows.some(p=>p.name===name);i++)name=base+" ("+i+")";
  put(savedKey(key),[{...rest,name,savedAt:at.toISOString()},...rows]);
  told(key);
}
// 양쪽 모두 고친 일정에서 하나를 고른다. 잠금 안에서 부른다. 고르는 동안 또 바뀌었으면 ok가 false다.
export function resolveConflict(key,{mine,theirs,useMine,label}){
  const now=local(key,null);
  if(stamp(now)!==stamp(theirs))return {ok:false,plan:now};
  keepAside(key,useMine?theirs:mine,label);
  return useMine?commit(key,mine,stamp(now)):{ok:true,plan:now};
}
export const plansOf=key=>({current:local(key,null),saved:local(savedKey(key),[])});
// 서버에서 받은 일정으로 바꾼다. 받는 동안 이 기기에서 고쳤으면 바꾸지 않고 false다.
export async function adopt(key,seen,{current,saved}){
  const done=await exclusive(key,()=>{
    const now=plansOf(key);
    if(!sameMarks(marksOf(now),seen))return false;
    put(savedKey(key),saved);
    if(current)put(key,{...current,day:now.current?.day??current.day});
    else drop(key);
    return true;
  });
  // storage 이벤트는 다른 창에만 간다. 이 창의 화면도 같은 방법으로 새로 읽게 한다.
  if(done)for(const name of [key,savedKey(key)])window.dispatchEvent(new window.StorageEvent("storage",{key:"nadeuri-v1:"+name}));
  return done;
}
