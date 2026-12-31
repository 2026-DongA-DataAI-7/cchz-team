import {h,C} from "../shared/ui.js";
import {t,language} from "../shared/locale.js";
import {PopField} from "./popField.js";
// 방문 시각을 고르는 칸. 브라우저 기본 창은 시를 더블클릭한 것을 알려 주지 않아 직접 그린다.
// 휴대폰은 손으로 돌려 고르는 기본 창을 그대로 쓴다.
const pad=n=>String(n).padStart(2,"0");
const HOURS=[12,1,2,3,4,5,6,7,8,9,10,11],MINUTES=Array.from({length:60},(_,i)=>i);
const FIRST="09:00",IDLE=1000;
const parts=v=>v.split(":").map(Number);
export function clockLabel(v){
  if(!v)return "--:--";
  const [hour,minute]=parts(v),half=t(hour<12?"오전":"오후"),clock=pad(hour%12||12)+":"+pad(minute);
  return language()==="en"?clock+" "+half:half+" "+clock;
}
// 열마다 고를 값. 칸을 누르거나 화살표로 옮기면 pick의 답이 새 시각이 된다.
export function columns(v){
  const [hour,minute]=parts(v),later=hour>=12?12:0;
  return [
    {name:"오전/오후",values:[0,12],now:later,text:n=>t(n?"오후":"오전"),pick:n=>pad(hour%12+n)+":"+pad(minute)},
    {name:"시",values:HOURS,now:hour%12||12,text:pad,pick:n=>pad(n%12+later)+":"+pad(minute),twice:true},
    {name:"분",values:MINUTES,now:minute,text:pad,pick:n=>pad(hour)+":"+pad(n),once:true},
  ];
}
export function TimeField(props){
  const own=globalThis.matchMedia&&!matchMedia("(pointer:coarse)").matches&&!!globalThis.HTMLElement?.prototype.showPopover;
  return own?h(TimePick,props):h(TimeWheel,props);
}
// 기본 창은 돌리는 동안에도 값을 보낸다. 칸을 벗어나거나 잠시 멈췄을 때 한 번만 알린다.
export class TimeWheel extends C{
  state={draft:null};
  componentWillUnmount(){clearTimeout(this.timer);}
  edit=e=>{
    clearTimeout(this.timer);
    this.setState({draft:e.target.value});
    this.timer=setTimeout(this.commit,IDLE);
  };
  commit=()=>{
    clearTimeout(this.timer);
    const {draft}=this.state;
    if(draft===null)return;
    this.setState({draft:null});
    if(draft!==this.props.value)this.props.change(draft);
  };
  render(){
    const {value,disabled,label}=this.props;
    return h("input",{type:"time",value:this.state.draft??value,disabled,"aria-label":label,onChange:this.edit,onBlur:this.commit});
  }
}
export class TimePick extends PopField{
  state={draft:null};
  open=()=>{
    this.cancelled=false;
    this.setState({draft:this.props.value||FIRST},()=>{
      this.show();
      for(const el of this.pop.querySelectorAll("[aria-pressed=true]"))this.center(el);
      this.focus(1);
    });
  };
  center(el){const list=el.parentNode;list.scrollTop=el.offsetTop-(list.clientHeight-el.offsetHeight)/2;}
  focus(column){
    const el=this.pop.children[column].querySelector("[aria-pressed=true]");
    el.focus({preventScroll:true});
    return el;
  }
  // 고르는 동안에는 창 안에서만 바뀌고, 닫힐 때 한 번 알린다. Esc는 바꾸지 않고 닫는다.
  toggled=e=>{
    if(e.newState!=="closed")return;
    this.unwatch();
    const {draft}=this.state;
    this.setState({draft:null});
    if(draft&&!this.cancelled&&draft!==this.props.value)this.props.change(draft);
  };
  keys=e=>{
    if(e.key==="Escape"){this.cancelled=true;return;}
    if(e.key==="Enter"){e.preventDefault();return this.done();}
    const at=[...this.pop.children].findIndex(x=>x.contains(e.target)),side={ArrowLeft:-1,ArrowRight:1}[e.key],step={ArrowUp:-1,ArrowDown:1}[e.key];
    if(at<0||!(side||step))return;
    e.preventDefault();
    if(side)return void this.focus((at+side+3)%3);
    const {values,now,pick}=columns(this.state.draft)[at];
    const next=values[(values.indexOf(now)+step+values.length)%values.length];
    this.setState({draft:pick(next)},()=>this.center(this.focus(at)));
  };
  render(){
    const {value,disabled,label}=this.props,shown=this.state.draft||value;
    return h("span",{className:"timePick"},
      h("button",{type:"button",className:"timePickBtn",disabled,ref:this.setButton,"aria-haspopup":"dialog",
        "aria-label":t(label)+" "+clockLabel(shown),onClick:this.open},clockLabel(shown)),
      h("span",{popover:"auto",role:"dialog","aria-label":label,className:"timePop"+(this.state.draft?" open":""),ref:this.setPop,onKeyDown:this.keys},
        ...columns(shown||FIRST).map(({name,values,now,text,pick,once,twice})=>
          h("span",{key:name,className:"timeCol",role:"group","aria-label":name},...values.map(n=>h("button",{
            key:n,type:"button","aria-pressed":n===now,tabIndex:n===now?0:-1,
            onClick:()=>this.setState({draft:pick(n)},once&&this.done),
            onDoubleClick:twice&&this.done||undefined},text(n)))))));
  }
}
