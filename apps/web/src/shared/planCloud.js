// 회원의 일정을 서버에 저장하고 다른 기기에서 고친 일정을 가져온다. 화면은 전처럼 이 기기의 일정을 본다.
import {api,local,store} from "./ui.js";
import {t} from "./locale.js";
import {adopt,isClosed,onPlanSaved,planKey,plansOf,syncKey} from "./planStore.js";
import {marksOf,mergePlans,sameMarks} from "./planMerge.js";
const WAIT=1200,AGAIN=30000;
export function startPlanCloud(user,{live,notify,request=api}){
  const key=planKey(user),markKey=syncKey(key);
  let timer=null,busy=null,again=false,told=false,seen=0,ended=false;
  const active=()=>!ended&&live()&&!isClosed(key);
  // 여러 창이 함께 보내지 않게 한다. 일정을 고치는 잠금과는 따로 둔다.
  const alone=work=>globalThis.navigator?.locks?.request?navigator.locks.request("nadeuri-v1:"+markKey,work):work();
  async function round(){
    for(let i=0;i<5&&active();i++){
      const remote=await request("plans");
      if(!active())return;
      seen=Date.now();
      const mine=plansOf(key),last=local(markKey,null),now=marksOf(mine);
      // 서버에 기록이 없으면 이 기기의 일정을 지우지 않고 올린다.
      const base=remote.rev&&last?.rev<=remote.rev?last:null;
      const next=!remote.rev?mine:base?.rev===remote.rev?mine:mergePlans(mine,remote,base?.marks,t("보관한 일정"));
      const marks=marksOf(next);
      if(!sameMarks(marks,now)&&!await adopt(key,now,next))continue;
      if(!active())return;
      if(remote.rev&&sameMarks(marks,marksOf(remote))||!remote.rev&&!next.current&&!next.saved.length)
        return store(markKey,{rev:remote.rev,marks});
      const saved=await request("plans",{base:remote.rev,...next});
      if(!active())return;
      if(!saved.conflict){
        store(markKey,{rev:saved.rev,marks});
        // 보내는 동안 더 고쳤으면 한 번 더 보낸다.
        if(sameMarks(marksOf(plansOf(key)),marks))return;
      }
    }
  }
  function sync(){
    if(busy){again=true;return busy;}
    clearTimeout(timer);
    busy=(async()=>{
      try{await alone(round);told=false;}
      catch(e){
        if(!active()||[401,404].includes(e.status))return;
        // 일정은 이 기기에 남아 있다. 한 번만 알리고 조금 뒤에 다시 보낸다.
        if(!told)notify(e.status===400?t(e.message):t("이 기기에만 저장했어요. 연결되면 다시 저장해요."));
        told=true;
        if(e.status!==400)timer=setTimeout(sync,AGAIN);
      }
    })().finally(()=>{
      busy=null;
      if(again&&active()){again=false;sync();}
    });
    return busy;
  }
  const soon=changed=>{
    if(changed!==key||!active())return;
    clearTimeout(timer);
    timer=setTimeout(sync,WAIT);
  };
  const look=()=>{
    if(!active())return;
    // 창을 가릴 때는 남은 저장을 바로 보내고, 다시 볼 때는 다른 기기의 수정을 가져온다.
    if(document.visibilityState==="hidden"){if(timer)sync();}
    else if(Date.now()-seen>AGAIN)sync();
  };
  const unhook=onPlanSaved(soon);
  document.addEventListener("visibilitychange",look);
  sync();
  return ()=>{
    ended=true;
    clearTimeout(timer);
    unhook();
    document.removeEventListener("visibilitychange",look);
  };
}
