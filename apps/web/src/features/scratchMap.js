import {C,h,api,btn,sameSession} from "../shared/ui.js";
import {ask,dialog} from "../shared/dialog.js";
import {AREAS} from "./scratch/areas.js";
import {areaName,artName} from "./scratch/areaNames.js";
import {SIZE,cover,left,picture,rub} from "./scratch/draw.js";
import {drag} from "./scratch/drag.js";
import {Effects,calm} from "./scratch/effects.js";
import {pieceCard,medalCard,spin} from "./scratch/spin.js";
import {RANKS,STEPS,stepAt,stepName,badgeFile} from "./scratch/ranks.js";
import {titleFor} from "./scratch/provinces.js";
import {ReliefMap,Shine,RankCard,Titles,Ladder,Grades} from "./scratch/board.js";
import {t,fill} from "./scratch/text.js";
// 이만큼 긁으면 나머지는 저절로 열린다.
const ENOUGH=.6;
const NONE=[];
const GUIDE="로그인하면 조각을 모을 수 있어요.";
const EVERY=new Set(AREAS.map(a=>a.key));
// 여행한 지역을 긁어 모으는 지도. 회원만 모으고, 비회원은 빈 지도와 다 모은 모습을 본다.
// 조각은 서버에 두며, 아래 요청은 모두 바뀐 뒤의 전체 목록을 돌려준다.
// view는 cover(긁는 중), piece(조각 보기), badge(승급)이다.
export class ScratchMap extends C{
  constructor(props){
    super(props);
    // keys가 null이면 회원의 조각을 아직 읽지 못한 것이다.
    this.state={keys:props.user?null:NONE,failed:false,all:false,area:null,view:null,percent:0,step:null,rise:-1,fresh:false,title:null,focus:null};
  }
  componentDidMount(){
    this.effects=new Effects(this.canvas);
    if(this.props.user)this.reload();
  }
  componentWillUnmount(){
    this.gone=true;
    this.clean();
  }
  // 화면을 떠났거나 계정이 바뀐 뒤에 온 답은 쓰지 않는다.
  live(){
    const same=sameSession();
    return ()=>same()&&!this.gone;
  }
  reload=async()=>{
    const live=this.live();
    this.setState({failed:false});
    try{
      const keys=await api("areas");
      if(live())this.setState({keys});
    }catch{
      if(live())this.setState({failed:true});
    }
  };
  // 조각을 담거나 비우는 요청은 한 번에 하나만 보낸다. 실패하면 알리고 null을 돌려준다.
  async change(send,message){
    if(this.saving)return null;
    this.saving=true;
    const live=this.live();
    try{
      const keys=await send();
      if(!live())return null;
      this.props.refit?.(keys);
      return keys;
    }catch(e){
      if(live())this.props.notify(t(e.status===401?e.message:message),"warn");
      return null;
    }finally{this.saving=false;}
  }
  clean(){
    this.card?.stop();
    this.card=null;
    this.effects?.stop();
  }
  opened(){
    const {all}=this.state,keys=this.state.keys||NONE;
    if(all)return EVERY;
    if(this.openedFrom!==keys){this.openedFrom=keys;this.openedSet=new Set(keys);}
    return this.openedSet;
  }
  label=name=>fill("{name}. 끌거나 화살표로 돌려 볼 수 있어요.",{name});
  middle(){
    const b=this.stage.getBoundingClientRect();
    return [b.left+b.width/2,b.top+b.height/2];
  }
  pick=area=>{
    if(!this.state.keys&&!this.state.all)return;
    const open=this.opened().has(area.key);
    if(!open&&!this.props.user)return this.invite();
    this.clean();
    this.setState({area,view:open?"piece":"cover",percent:0,step:null,rise:-1,fresh:false,title:null},()=>{
      if(!this.box.open)this.box.showModal();
      if(open)this.turn(area,false);
      else this.lay(area);
    });
  };
  async invite(){
    if(await dialog({title:GUIDE,action:"로그인하기"}))this.props.login();
  }
  // 흙을 덮고 긁을 준비를 한다.
  lay(area){
    this.stage.innerHTML=picture(area)+"<canvas></canvas>";
    const canvas=this.stage.lastChild,brush=cover(canvas,area,Math.min(2,window.devicePixelRatio||1)),full=left(brush)||1;
    let from=null;
    const at=e=>{const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)*SIZE/b.width,(e.clientY-b.top)*SIZE/b.height];};
    const start=e=>{from=at(e);rub(brush,from,from);};
    const move=e=>{
      const to=at(e);
      rub(brush,from,to);
      from=to;
      this.effects.dust(e.clientX,e.clientY);
    };
    const end=()=>{
      const done=1-left(brush)/full;
      if(done>=ENOUGH)this.gain();
      else this.setState({percent:Math.round(done*100)});
    };
    drag(canvas,{start,move,end});
  }
  gain=async()=>{
    const {area,view}=this.state;
    if(view!=="cover")return;
    const keys=await this.change(()=>api("areas",{key:area.key}),"조각을 저장하지 못했어요.");
    if(!keys)return;
    // 저장하는 동안 창을 닫았으면 지도만 바꾼다.
    if(this.state.area!==area)return this.setState({keys});
    const before=stepAt(this.state.keys.length),after=stepAt(keys.length);
    this.setState({keys,view:"piece",fresh:true,rise:after>before?after:-1,title:titleFor(area.key,new Set(keys))},()=>{
      this.turn(area,true);
      this.effects.burst(...this.middle());
      this.stage.firstChild.focus({preventScroll:true});
    });
  };
  turn(area,entering){
    this.card=spin(this.stage,pieceCard(area,(this.state.keys||NONE).indexOf(area.key)+1),this.label(areaName(area)),entering);
  }
  promote=()=>{
    const step=STEPS[this.state.rise];
    this.card?.stop();
    this.setState({view:"badge",step,rise:-1},()=>{
      this.card=spin(this.stage,medalCard(badgeFile(step)),this.label(stepName(step)),true);
      this.effects.burst(...this.middle(),RANKS[step.rank].light);
      this.stage.firstChild.focus({preventScroll:true});
    });
  };
  closed=()=>{
    this.clean();
    this.stage.replaceChildren();
    this.setState({area:null,view:null,step:null,rise:-1});
  };
  // 고른 칭호의 도를 지도에서 짚는다. 지도가 화면 밖이면 지도로 올라간다.
  point=focus=>{
    this.setState({focus});
    if(focus!==null&&this.sea.getBoundingClientRect().bottom<window.innerHeight*.6)this.sea.scrollIntoView({behavior:calm()?"auto":"smooth",block:"center"});
  };
  restart=async()=>{
    if(!(await ask("담은 조각을 모두 지울까요?")))return;
    const keys=await this.change(()=>api("areas",undefined,"DELETE"),"조각을 지우지 못했어요.");
    if(keys)this.setState({keys,all:false});
  };
  words(){
    const {area,view,percent,step,fresh,title:won}=this.state;
    if(view==="badge")return [fill("이제 {name}이에요.",{name:stepName(step)}),fill("{name} 휘장을 받았어요.",{name:t(RANKS[step.rank].material)})];
    if(!area)return ["",""];
    const title=areaName(area)+" · "+artName(area);
    if(view==="cover")return [title,percent?fill("{n}% 긁었어요.",{n:percent}):t("손끝으로 문질러 보세요.")];
    if(won)return [title,fill("{name} 칭호를 얻었어요.",{name:t(won)})];
    return [title,fresh?fill("{name} 조각을 담았어요.",{name:areaName(area)}):t("끌어서 돌려 보세요.")];
  }
  dialog(){
    const {view,rise}=this.state,[title,text]=this.words();
    return h("dialog",{ref:n=>{this.box=n;},className:"scratch-dialog"+(view&&view!=="cover"?" lit":""),"aria-labelledby":"scratch-title",onClose:this.closed},
      h("div",{className:"scratch-glow","aria-hidden":true}),
      h("canvas",{ref:n=>{this.canvas=n;},className:"scratch-light","aria-hidden":true}),
      h("h2",{id:"scratch-title"},title),
      h("p",{"aria-live":"polite"},text),
      h("div",{ref:n=>{this.stage=n;},className:"scratch-stage"}),
      h("div",{className:"scratch-actions"},
        view==="cover"&&btn("한 번에 열기",this.gain),
        view==="piece"&&btn("뒤집기",()=>this.card?.flip()),
        rise>=0?btn("새 휘장 받기",this.promote,"btn primary"):btn("지도에서 보기",()=>this.box.close(),"btn primary")));
  }
  render(){
    const {keys,all,failed,focus}=this.state,open=this.opened(),count=all?AREAS.length:keys?.length;
    return h("div",{className:"scratch"},
      h("div",{className:"scratch-top"},
        h("section",{className:"scratch-side"},
          h("header",null,h("h1",null,"나들이 지도"),count!==undefined&&h("p",{className:"scratch-count"},h("b",null,count)," ",fill("/ {n}조각",{n:AREAS.length}))),
          count===undefined
            ?h("p",{role:"status"},failed?"조각을 불러오지 못했어요.":"조각을 불러오는 중…",failed&&btn("다시 불러오기",this.reload))
            :h(RankCard,{count}),
          h("div",{className:"scratch-actions"},
            btn(all?"내 지도로":"다 모은 모습",()=>this.setState({all:!all}),"btn primary",{"aria-pressed":all}),
            !!keys?.length&&btn("처음부터",this.restart)),
          h("small",null,!this.props.user?GUIDE:"지금은 미리보기라 어느 조각이나 열 수 있어요. 앱이 나오면 3시간 머문 곳만 열려요.")),
        h("div",{ref:n=>{this.sea=n;},className:"scratch-sea"},
          h(ReliefMap,{open,pick:this.pick,lang:this.props.lang}),
          h(Shine,{open,focus}),
          ...["cloud","cloud","boat"].map((name,i)=>h("img",{key:i,className:"scratch-sky sky"+i,src:`/assets/scratch/${name}.webp`,alt:""}))),
        h("section",{className:"scratch-side scratch-won"},h("h2",null,"정복 칭호"),h("p",null,"누르면 지도에서 어디인지 보여요."),h(Titles,{open,focus,pick:this.point}))),
      h("section",{className:"scratch-part"},h("h2",null,"계급도"),h("p",null,"조각을 모을수록 한 칸씩 올라가요."),h(Ladder,{count:count||0})),
      h("section",{className:"scratch-part"},h("h2",null,"세부 단계"),h("p",null,"계급마다 3급에서 1급까지 올라가요."),h(Grades,{count:count||0})),
      this.dialog());
  }
}
