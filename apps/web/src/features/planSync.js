import {local} from "../shared/ui.js";
import {dialog} from "../shared/dialog.js";
import {t} from "../shared/locale.js";
import {stamp,exclusive,commit,resolveConflict} from "../shared/planStore.js";
// 한 창의 일정을 저장하고 다른 창과 맞춘다. 화면은 show(일정)와 notify(문구)로만 알린다.
export class PlanSync {
  constructor(key,{show,notify}){
    Object.assign(this,{key,show,notify,unsaved:null,settling:false});
    this.loaded=local(key,null);
    this.base=stamp(this.loaded);
  }
  start(){window.addEventListener("storage",this.changed);window.addEventListener("pageshow",this.follow);}
  stop(){window.removeEventListener("storage",this.changed);window.removeEventListener("pageshow",this.follow);}
  // 저장은 잠금 안에서 짧게 끝낸다. 잠금이 없는 브라우저에서는 바로 저장한다.
  save(plan,message=""){
    this.unsaved=plan;
    return this.flush(message);
  }
  flush(message){
    const done=r=>{
      if(!r)return;
      // 화면을 떠난 뒤에 충돌을 알아도 수정한 내용을 잃지 않게 묻는다.
      if(!r.ok)return this.settle(r.plan);
      this.notify(message);
    };
    const failed=e=>this.notify(e.message);
    try{
      const result=exclusive(this.key,()=>this.write());
      return result?.then?result.then(done,failed):done(result);
    }catch(e){failed(e);}
  }
  write(){
    if(!this.unsaved||this.settling)return null;
    const r=commit(this.key,this.unsaved,this.base);
    if(r.ok){this.base=stamp(r.plan);this.unsaved=null;}
    return r;
  }
  // 두 창에서 모두 고쳤을 때만 묻는다. 고르지 않은 쪽은 저장한 일정에 남는다.
  async settle(theirs){
    if(this.settling)return;
    this.settling=true;
    let done=false;
    try{
      for(let r={ok:false,plan:theirs};!r.ok;){
        theirs=r.plan;
        const useMine=await dialog({title:"다른 창에서도 일정을 수정했어요.",
          description:t("이 창의 일정으로 저장할까요? 취소하면 다른 창의 일정을 불러와요. 선택하지 않은 일정은 저장한 일정에 보관해요."),
          action:"이 창의 일정으로 저장"});
        r=await exclusive(this.key,()=>this.choose(theirs,useMine));
      }
      done=true;
      this.notify(t("선택하지 않은 일정을 저장한 일정에 보관했어요."));
    }catch(e){this.notify(e.message);}
    finally{this.settling=false;}
    // 고른 뒤에 더 고친 내용을 이어서 저장한다. 실패했으면 되풀이하지 않고 다음 수정 때 저장한다.
    if(done&&this.unsaved)return this.flush("");
  }
  // 잠금을 얻은 순간의 최신 수정까지 함께 처리한다. 화면도 같은 순간에 바꿔야 이후의 수정이 고른 일정 위에 쌓인다.
  choose(theirs,useMine){
    const r=resolveConflict(this.key,{mine:this.unsaved,theirs,useMine,label:t("보관한 일정")});
    if(r.ok){
      this.base=stamp(r.plan);
      this.unsaved=null;
      if(!useMine)this.show(r.plan);
    }
    return r;
  }
  changed=e=>{if(e.key===null||e.key==="nadeuri-v1:"+this.key)this.follow();};
  // 이 창에 저장하지 못한 수정이 없으면 묻지 않고 최신 일정으로 맞춘다.
  follow=()=>{
    const now=local(this.key,null);
    if(this.unsaved||stamp(now)===this.base)return;
    this.base=stamp(now);
    this.show(now);
  };
}
