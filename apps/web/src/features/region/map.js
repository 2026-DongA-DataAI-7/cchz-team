import {h,C} from "../../shared/ui.js";
import {between,closeUp,ease,fit,ramp} from "./camera.js";
import {CLOUD,KOREA,WORLD,KoreaArt,LandArt} from "./draw.js";
import {LANDS,RATIO} from "./lands.js";
import {shapeOf} from "./shapes.js";
// 지역을 고르는 그림 지도. 전국 그림 위에 고른 시도의 그림을 같은 좌표로 겹쳐 두고 카메라 하나로 다가간다.
// grouped면 전국을 "서울·경기"처럼 묶어 고른다. group을 주면 그 묶음으로 다가가 안의 시도를 고른다.
// level은 다가간 정도다. 0은 전국, 1은 시도(고른 시·군이 있으면 반쯤 다가간다), 2는 시·군까지 끝까지다.
const FLY=700,PAD=14;
// 시·군 이름표가 READ보다 작아지면 읽을 수 없으므로 고른 곳의 이름만 SHOWN 크기로 적는다(px).
const READ=8,SHOWN=11;
// 움직임을 줄이라고 했거나 느린 기기에서는 바로 바꾼다.
const still=()=>matchMedia("(prefers-reduced-motion:reduce)").matches||navigator.hardwareConcurrency<=2||navigator.deviceMemory<=2;
// 화면 가운데에서 바깥으로 흩어지는 구름의 [가로, 세로 방향, 크기].
const CLOUDS=[[-1,-.55,1],[1,-.3,1.2],[-.8,.75,1.25],[.95,.8,.9]];
// 전국이나 "서울·경기" 같은 묶음이면 시도가 없다.
const provinceIn=value=>{const name=value?.split(" ")[0];return name in LANDS?name:null;};
const show=(el,v)=>{el.style.opacity=v;el.style.visibility=v>.001?"visible":"hidden";};
const spotIn=el=>{const a=el.getBoundingClientRect(),b=el.closest(".rg-side").parentElement.getBoundingClientRect();return [a.left-b.left,a.top-b.top];};
export class RegionMap extends C{
  run=0;
  scale={};
  keep=Object.fromEntries(["side","frame","view","korea","land","sky"].map(name=>[name,el=>{this[name]=el;}]));
  level({value,level}=this.props){return provinceIn(value)?level:0;}
  goal(p=this.props){const level=this.level(p);return level?p.value+level:p.group?.value||"";}
  depth(p){return this.level(p)?2:p.group?1:0;}
  componentDidMount(){this.settle();this.observer=new ResizeObserver(this.resized);this.observer.observe(this.side);}
  componentWillUnmount(){this.run++;this.observer.disconnect();}
  // 창 크기만이 아니라 스크롤 막대나 옆 칸 때문에 지도 칸이 달라져도 다시 맞춘다. 단계가 바뀌며 달라진 크기는 이미 재 두었다(room).
  resized=()=>{if(this.side.clientWidth!==this.edge[0]||this.side.clientHeight!==this.edge[1])this.settle();};
  // 단계가 바뀌면 지도 칸의 자리도 달라지므로, 보이던 자리에서 이어 가게 적어 둔다.
  componentWillUpdate(){this.spot=this.live&&spotIn(this.frame);}
  componentDidUpdate(prev){
    if(this.goal(prev)===this.goal()&&provinceIn(prev.value)===provinceIn(this.props.value))return;
    // 다가가는 사이에 안의 시도를 골라도 멈추지 않는다.
    if(this.goal(prev)===this.goal()&&!this.level()&&this.view.classList.contains("moving"))return;
    // 다른 시도로 바뀌면 이어서 움직일 자리가 없다.
    const same=!this.level(prev)||!this.level()||provinceIn(prev.value)===provinceIn(this.props.value);
    if(!this.live||!same||this.goal(prev)===this.goal()||still())return this.settle();
    this.fly(this.live,this.spot,this.depth(prev),this.depth(this.props));
  }
  camera(f){
    const {value,group}=this.props,level=this.level();
    if(!level&&group)return {...fit(LANDS[group.home].box,f),mix:0};
    if(!level)return {...fit(KOREA,f),mix:0};
    const land=LANDS[provinceIn(value)].box,part=value.includes(" ")&&shapeOf(value);
    return {...(part?closeUp(land,part.box,level===1?.5:1,f):fit(land,f)),mix:1};
  }
  // 멈춰 있을 때의 지도 칸 크기. 화면 크기에 맞춰 CSS가 정한다.
  room(){this.frame.style.cssText="";this.edge=[this.side.clientWidth,this.side.clientHeight];return [this.view.clientWidth,this.view.clientHeight];}
  settle=()=>{
    this.run++;
    const f=this.room();
    // 휴대폰의 분류 단계처럼 지도가 접혀 있으면 다시 펼칠 때 자리를 잡는다.
    this.live=null;
    if(!f[0])return;
    this.view.classList.remove("moving");
    const c=this.camera(f);
    this.size(c);this.put(c);
  };
  // 땅을 멈춰 있을 배율로 한 번 그려 두고, 움직일 때는 늘리고 옮기기만 해서 가볍다.
  size(c){this.lay("korea",WORLD,c.mix?this.scale.korea||c.s:c.s);if(this.land&&c.mix){this.lay("land",this.box(),c.s);this.readable(c.f);}}
  lay(name,box,s){this.scale[name]=s;this[name].style.width=box[2]*s+"px";this[name].style.height=box[3]*s+"px";}
  // 멈춰 있을 때의 지도 크기로 이름표를 다 적을지 정한다.
  readable(f){
    this.name=this.land.querySelector(".rg-names").dataset.size;
    this.few=this.name*fit(this.box(),f).s<READ;
    this.land.classList.toggle("few",this.few);
  }
  box(){return LANDS[provinceIn(this.props.value)].box;}
  place(name,box,{x,y,s,f}){this[name].style.transform=`translate(${f[0]/2+(box[0]-x)*s}px,${f[1]/2+(box[1]-y)*s}px) scale(${s/this.scale[name]})`;}
  // 한 장면을 그린다. mix는 0이면 전국, 1이면 시도 그림이다.
  put(c){
    const {mix,f}=this.live=c,{korea,land}=this;
    this.place("korea",WORLD,c);show(korea,mix<1?1:0);korea.style.setProperty("--names",1-ramp(mix,0,.18));korea.style.setProperty("--sod",1-ramp(mix,.45,.65));
    if(land&&this.scale.land){
      this.place("land",this.box(),c);show(land,ramp(mix,.42,.8));land.style.setProperty("--names",ramp(mix,.84,1));
      land.style.setProperty("--plate",this.few?SHOWN/(this.name*c.s):Math.min(1,fit(this.box(),f).s/c.s));
    }
    const q=ramp(mix,.08,.86),r=(.12+q*q*1.05)*.62;
    CLOUDS.forEach(([x,y,k],i)=>{const e=this.sky.children[i];show(e,Math.sin(Math.PI*q)*.7);e.style.transform=`translate(-50%,-50%) translate(${x*r*f[0]}px,${y*r*f[1]}px) scale(${(.35+q*q*1.5)*k})`;});
  }
  fly(from,[left,top],before,after){
    const id=++this.run,to=this.camera(this.room());
    if(!to.f[0])return this.settle();
    const now=spotIn(this.frame),dx=left-now[0],dy=top-now[1],near=before&&after;
    const ms=FLY*(near?.75:after?1:.75);
    if(this.land){const land=after>1;this.lay("land",this.box(),land?to.s:from.s);this.readable(land?to.f:from.f);}
    this.view.classList.add("moving");
    let start;
    const tick=time=>{
      if(id!==this.run)return;
      start??=time;
      const p=Math.min(1,Math.max(0,time-start)/ms);
      if(p===1)return this.settle();
      const e=ease(p),c={...between(from,to,e),mix:from.mix+(to.mix-from.mix)*e};
      this.frame.style.cssText=`inset:auto;left:0;top:0;width:${c.f[0]+PAD}px;height:${c.f[1]+PAD}px;transform:translate(${dx*(1-e)}px,${dy*(1-e)}px)`;
      this.put(c);
      requestAnimationFrame(tick);
    };
    tick(performance.now());
  }
  render(){
    const {regions,districts=[],value,choose,grouped,group}=this.props,province=provinceIn(value),far=!this.level(),r=this.keep;
    return h("div",{className:"rg-side",ref:r.side,style:{"--ratio":far&&!group?KOREA[2]/KOREA[3]:RATIO}},h("div",{className:"rg-frame",ref:r.frame},
      h("div",{className:"rg-view",ref:r.view,"data-near":far?undefined:""},
        h("div",{className:"rg-lay rg-korea"+(group?" parts":""),ref:r.korea},h(KoreaArt,{regions,value:province||value,choose,grouped,group})),
        // 시도를 고르면 미리 그려 두어 다음을 누를 때 바로 다가간다.
        province&&h("div",{key:province,className:"rg-lay rg-land",ref:r.land},h(LandArt,{province,districts,value,choose})),
        h("div",{className:"rg-sky",ref:r.sky,"aria-hidden":true},...CLOUDS.map((_,i)=>h("div",{key:i,dangerouslySetInnerHTML:{__html:CLOUD}}))))));
  }
}
