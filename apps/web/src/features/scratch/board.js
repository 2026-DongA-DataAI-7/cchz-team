import {C,h} from "../../shared/ui.js";
import {AREAS} from "./areas.js";
import {areaName} from "./areaNames.js";
import {RANKS,STEPS,stepAt,stepName,badgeFile} from "./ranks.js";
import {NATION,PROVINCES,finished,opened} from "./provinces.js";
import {LINES} from "./provinceLines.js";
import {t,fill} from "./text.js";
const WIDTH=1640,HEIGHT=2254,X=1.62443,Y=1.43429,PLACE=`translate(160.968 131.729) scale(${X} ${Y})`;
export const badge=(step,alt="")=>h("img",{className:"scratch-badge",src:badgeFile(step),alt,loading:"lazy"});
// 덮인 지도 위에, 연 조각의 모양만큼만 다 모은 지도를 겹친다.
export class ReliefMap extends C{
  state={at:0};
  shouldComponentUpdate(next,state){return next.open!==this.props.open||next.lang!==this.props.lang||state!==this.state;}
  // Tab으로는 한 번만 들르고, 그 안에서는 화살표로 옮긴다.
  // 이 React는 SVG의 tabIndex를 소문자로 바꿔 주지 않아 tabindex로 쓴다.
  move(e,i){
    const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
    if(e.key==="Enter"||e.key===" "){e.preventDefault();return this.props.pick(AREAS[i]);}
    if(!step)return;
    e.preventDefault();
    const at=(i+step+AREAS.length)%AREAS.length,list=e.currentTarget.parentNode;
    this.setState({at},()=>list.children[at].focus());
  }
  render(){
    const {open,pick}=this.props;
    return h("svg",{className:"scratch-map",viewBox:`0 0 ${WIDTH} ${HEIGHT}`,role:"group","aria-label":t("나들이 지도")},
      h("image",{href:"/assets/scratch/map0.webp",width:WIDTH,height:HEIGHT}),
      ...AREAS.filter(a=>open.has(a.key)).map(a=>h("g",{key:a.key},h("clipPath",{id:"scratch-"+a.key},h("path",{transform:PLACE,d:a.d})),h("image",{href:"/assets/scratch/map1.webp",width:WIDTH,height:HEIGHT,clipPath:`url(#scratch-${a.key})`}))),
      h("g",{key:"lines",transform:PLACE,className:"scratch-lines"},...PROVINCES.map((p,i)=>h("path",{key:p.title,d:LINES[i].d}))),
      h("g",{key:"areas",transform:PLACE},...AREAS.map((a,i)=>h("path",{
        key:a.key,d:a.d,"data-area":a.key,role:"button",tabindex:i===this.state.at?0:-1,
        "aria-label":fill(open.has(a.key)?"{name}, 열림":"{name}, 아직 긁지 않음",{name:areaName(a)}),
        onClick:()=>{this.setState({at:i});pick(a);},onKeyDown:e=>this.move(e,i),
      }))));
  }
}
export function RankCard({count}){
  const at=stepAt(count),step=STEPS[at],next=STEPS[at+1],from=step?.need||0;
  return h("div",{className:"scratch-rank"},
    step?badge(step):h("div",{className:"scratch-none"}),
    h("div",null,
      h("small",null,step?fill("{name} 휘장",{name:t(RANKS[step.rank].material)}):t("아직 계급이 없어요")),
      h("b",null,step?stepName(step):t("첫걸음 전")),
      next?h("div",{className:"scratch-bar","aria-hidden":true},h("i",{style:{width:Math.round((count-from)/(next.need-from)*100)+"%"}})):null,
      h("span",null,next?fill("{name}까지 {n}조각",{name:stepName(next),n:next.need-count}):t("모든 조각을 모았어요."))));
}
const ALL=[...PROVINCES,NATION];
// 지도 위에 겹치는 빛. 다 모은 도는 금빛으로 두르고, 고른 도만 남기고 나머지는 어둡게 덮는다.
// 번지는 빛은 따로 그려, 밝기가 바뀔 때 지도를 다시 그리지 않게 한다.
export function Shine({open,focus}){
  const whole=finished(NATION,open),gold=whole?[ALL.length-1]:PROVINCES.map((p,i)=>i).filter(i=>finished(PROVINCES[i],open));
  const layer=(name,...paths)=>h("svg",{key:name,className:"scratch-layer "+name,viewBox:`0 0 ${WIDTH} ${HEIGHT}`,"aria-hidden":true},h("g",{transform:PLACE},...paths));
  const line=(i,name)=>h("path",{key:i+name,className:name,d:LINES[i].d});
  return [
    layer("scratch-halo"+(whole?" whole":""),...gold.map(i=>line(i,"halo"))),
    layer("scratch-rim",...gold.map(i=>line(i,"rim")),
      ...(focus===null||focus===ALL.length-1?[]:PROVINCES.map((p,i)=>i===focus?null:line(i,"dim"))),
      focus===null?null:line(focus,"spot")),
  ];
}
const shape=i=>{
  const [x,y,wide,high]=LINES[i].box;
  return h("svg",{className:"scratch-shape",viewBox:[x*X-14,y*Y-14,wide*X+28,high*Y+28].join(" "),"aria-hidden":true},h("path",{transform:`scale(${X} ${Y})`,d:LINES[i].d}));
};
// 도마다 얼마나 모았는지와 받은 칭호. 누르면 지도에서 그 도를 짚어 준다.
export function Titles({open,focus,pick}){
  return h("ul",{className:"scratch-titles"},...ALL.map((p,i)=>{
    const n=opened(p,open),all=p.keys.length,on=n===all;
    return h("li",{key:p.title},h("button",{type:"button",className:(on?"on":"")+(focus===i?" now":""),"aria-pressed":focus===i,onClick:()=>pick(focus===i?null:i)},
      shape(i),
      h("span",{className:"scratch-title"},h("b",null,t(p.title)),h("small",null,t(p.where))),
      h("span",{className:"scratch-score"},on?t("정복"):[h("b",{key:"n"},n),"/"+all]),
      h("span",{className:"scratch-bar","aria-hidden":true},h("i",{style:{width:Math.round(n/all*100)+"%"}}))));
  }));
}
export function Ladder({count}){
  const mine=STEPS[stepAt(count)];
  return h("ol",{className:"scratch-ladder"},...RANKS.map((r,rank)=>{
    const now=mine?.rank===rank,top=STEPS.findLast(s=>s.rank===rank);
    return h("li",{key:r.name,className:"rank"+rank+(now?" now":!mine||rank>mine.rank?" ahead":""),style:{"--i":rank},"aria-current":now?"step":undefined},
      now?h("img",{className:"scratch-rani",src:"/assets/scratch/rani-hat.webp",alt:"지금 내 계급"}):null,
      h("div",{className:"scratch-step"},badge(now?mine:top),
        h("div",null,h("b",null,now?stepName(mine):t(r.name)),h("span",null,t(r.material)),h("span",null,fill("{n}조각",{n:r.at[0]})))));
  }));
}
export function Grades({count}){
  const mine=stepAt(count);
  return h("div",{className:"scratch-grades"},...RANKS.map((r,rank)=>h("div",{key:r.name,className:"scratch-row rank"+rank},
    h("b",null,t(r.name),h("small",null,t(r.material))),
    ...STEPS.map((s,i)=>s.rank===rank&&h("div",{key:i,className:"scratch-grade"+(i<=mine?" on":"")+(i===mine?" now":""),"aria-current":i===mine?"step":undefined},
      badge(s),h("span",null,s.grade?h("strong",null,fill("{n}급",{n:s.grade})):null," ",fill("{n}조각",{n:s.need})))))));
}
