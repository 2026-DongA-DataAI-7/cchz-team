// 이름 옆에 보여 줄 휘장과 칭호를 고르는 창, 그리고 프로필과 리뷰에서 그것을 보여 주는 조각들.
import {C,h,api,btn,icon,sameSession} from "../shared/ui.js";
import {Avatar} from "./avatar.js";
import {RANKS,STEPS,badgeFile,stepName} from "./scratch/ranks.js";
import {HONORS,bestStep,faceFile,fit,frameFile,honorOf,medalFile} from "./scratch/honors.js";
import {finished,opened} from "./scratch/provinces.js";
import {t,fill} from "./scratch/text.js";
const TABS=["badge","honor"];
// 휘장의 테두리를 두른 프로필 사진. 모든 휘장 그림은 구멍의 자리와 크기가 같다.
export function Portrait({user}){
  const step=STEPS[user.badge];
  return step?h("span",{className:"framed"},h(Avatar,{user}),h("img",{className:"rim",src:frameFile(step),alt:""}))
    :h(Avatar,{user});
}
export function Names({user}){
  const step=STEPS[user.badge],honor=honorOf(user.honor);
  if(!step&&!honor)return null;
  return h("span",{className:"wornNames"},
    step&&h("span",{className:"wornBadge tier"+step.rank},h("img",{src:badgeFile(step),alt:""}),stepName(step)),
    honor&&h("span",{className:"wornHonor"+(honor===HONORS.at(-1)?" top":"")},h("img",{src:faceFile(honor),alt:""}),t(honor.title)));
}
// 고를 것 하나. 받지 못한 것은 회색으로 보여 주고 고를 수 없다.
function Choice({name,picked,locked,pick,children}){
  return h("label",{className:"wearItem"+(locked?" locked":"")},
    h("input",{type:"radio",name,checked:picked,disabled:locked,onChange:pick}),
    picked?h("span",{className:"wearMark on"},icon("check",14)):locked?h("span",{className:"wearMark"},icon("lock",18)):null,
    ...children);
}
export class Showcase extends C{
  // keys가 null이면 조각을 아직 읽지 못한 것이다. badge와 honor는 고르는 중인 값이다.
  state={tab:"badge",keys:null,failed:false,busy:false,error:"",badge:null,honor:null};
  componentWillUnmount(){this.gone=true;}
  // 화면을 떠났거나 계정이 바뀐 뒤에 온 답은 쓰지 않는다. 창을 닫았다 다시 열면 앞의 요청도 버린다.
  live(){
    const same=sameSession(),turn=this.turn;
    return ()=>same()&&!this.gone&&turn===this.turn;
  }
  open=()=>{
    this.box.showModal();
    this.load();
  };
  load=async()=>{
    this.turn=(this.turn||0)+1;
    const live=this.live();
    this.setState({keys:null,failed:false,busy:false,error:""});
    try{
      const keys=await api("areas");
      if(live())this.setState({keys,...fit(this.props.user,keys)});
    }catch{
      if(live())this.setState({failed:true});
    }
  };
  save=async()=>{
    const {badge,honor,busy,keys}=this.state;
    if(busy||!keys)return;
    const live=this.live(),same=sameSession();
    this.setState({busy:true,error:""});
    try{
      const user=await api("showcase",{badge:badge===null?null:STEPS[badge].rank,honor});
      // 창을 닫은 뒤에 저장이 끝났어도 같은 회원이면 이름 옆은 바꾼다.
      if(same())this.props.updated(user);
      if(live())this.box.close();
    }catch(e){
      if(live())this.setState({error:e.message});
    }finally{
      if(live())this.setState({busy:false});
    }
  };
  closed=()=>{this.turn++;};
  tabKey=e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();
    const tab=TABS.find(x=>x!==this.state.tab),list=e.currentTarget;
    this.setState({tab},()=>list.querySelector("[aria-selected=true]").focus());
  };
  none(kind,text){
    return h(Choice,{key:"none",name:"wear-"+kind,picked:this.state[kind]===null,pick:()=>this.setState({[kind]:null})},
      h("span",{className:"wearNone"}),h("b",null,"표시 안 함"),h("small",null,text));
  }
  badges(){
    const {keys,badge}=this.state;
    return [this.none("badge","휘장 없이"),...RANKS.map((r,rank)=>{
      const best=bestStep(rank,keys.length),own=best>=0,step=own?STEPS[best]:STEPS.find(s=>s.rank===rank);
      return h(Choice,{key:r.name,name:"wear-badge",picked:own&&badge===best,locked:!own,pick:()=>this.setState({badge:best})},
        h("img",{src:badgeFile(step),alt:""}),
        h("b",null,own?stepName(step):t(r.name)),
        h("small",null,own?fill("{name} 휘장",{name:t(r.material)}):fill("{n}조각부터",{n:step.need})));
    })];
  }
  honors(){
    const open=new Set(this.state.keys),own=p=>finished(p,open);
    return [this.none("honor","칭호 없이"),...[...HONORS].sort((a,b)=>own(b)-own(a)).map(p=>{
      const n=opened(p,open),all=p.keys.length,on=own(p);
      return h(Choice,{key:p.title,name:"wear-honor",picked:this.state.honor===p.title,locked:!on,pick:()=>this.setState({honor:p.title})},
        h("img",{src:medalFile(p),alt:""}),
        h("b",null,t(p.title)),h("small",null,t(p.where)),
        on?h("small",null,"정복"):h("small",null,fill("{n}조각",{n:n+"/"+all})),
        on?null:h("span",{className:"wearBar","aria-hidden":true},h("i",{style:{width:Math.round(n/all*100)+"%"}})));
    })];
  }
  look(){
    const user={...this.props.user,badge:this.state.badge,honor:this.state.honor},names=user.badge===null&&!user.honor?h("small",null,"표시 안 함"):h(Names,{user});
    return h("section",{className:"wearLook","aria-label":t("미리보기")},
      h("h3",null,"미리보기"),
      h(Portrait,{user}),
      h("div",{className:"wearWho"},h("strong",{translate:"no"},user.nickname),names),
      h("div",{className:"wearReview","aria-hidden":true},h("h3",null,"리뷰에서"),
        h("div",null,h("strong",{translate:"no"},user.nickname),names,h("i",null),h("i",null))));
  }
  render(){
    const {tab,keys,failed,busy,error}=this.state;
    const counts=keys&&{badge:[RANKS.filter((r,i)=>bestStep(i,keys.length)>=0).length,RANKS.length],
      honor:[HONORS.filter(p=>finished(p,new Set(keys))).length,HONORS.length]};
    const tabs=h("div",{className:"wearTabs",role:"tablist","aria-label":t("휘장·칭호 관리"),onKeyDown:this.tabKey},
      ...TABS.map(k=>btn([k==="badge"?"휘장":"칭호",counts&&h("span",{key:"n"},counts[k].join("/"))],()=>this.setState({tab:k}),"",
        {key:k,id:"wear-tab-"+k,role:"tab","aria-selected":tab===k,"aria-controls":"wear-panel",tabIndex:tab===k?0:-1})));
    const panel=keys?[
      h("p",{key:"p"},tab==="badge"?fill("조각 {n}개를 모았어요. 받은 휘장을 골라요.",{n:keys.length}):t("도 하나를 다 모으면 칭호를 받아요.")),
      h("div",{key:tab,className:"wearGrid "+tab,role:"radiogroup","aria-labelledby":"wear-tab-"+tab},...(tab==="badge"?this.badges():this.honors())),
    ]:failed?[h("p",{key:"p",role:"alert"},"조각을 불러오지 못했어요."),btn("다시 시도",this.load,"btn",{key:"again"})]
      :[h("p",{key:"p",role:"status"},"조각을 불러오는 중…")];
    return [
      btn("휘장 관리",this.open,"btn",{key:"open","aria-haspopup":"dialog"}),
      h("dialog",{key:"box",ref:n=>{this.box=n;},className:"wearBox","aria-labelledby":"wear-title",onClose:this.closed,
        onClick:e=>{if(e.target===this.box)this.box.close();}},
        h("header",null,h("h2",{id:"wear-title"},"휘장·칭호 관리"),btn(icon("x",22),()=>this.box.close(),"wearShut",{"aria-label":"닫기"})),
        h("div",{className:"wearMain"},this.look(),
          h("section",{className:"wearPick"},tabs,h("div",{id:"wear-panel",className:"wearPanel",role:"tabpanel","aria-labelledby":"wear-tab-"+tab},...panel))),
        h("footer",null,h("span",{role:"alert"},error),
          btn("취소",()=>this.box.close()),
          btn("저장하기",this.save,"btn primary",{disabled:busy||!keys}))),
    ];
  }
}
