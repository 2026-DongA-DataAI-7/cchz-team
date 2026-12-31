import {canonical} from "../shared/categories.js";
import {canRecommend} from "../shared/placePolicy.js";
import { h, C, api, btn, categoryIcon } from "../shared/ui.js";
import { t } from "../shared/locale.js";

import {slides} from "../shared/slides.js";
export {slides};
export function destination(target, {go, items=[], regionSearch}) {
  if (!target) return null;
  const {placeId,region}=target,category=canonical(target.category);
  if (category && Object.prototype.hasOwnProperty.call(categoryIcon, category))
    return () => go(category);
  if (placeId && items.some(p=>p.id===placeId && canRecommend(p)&&(!target.experience||p.products?.some(x=>x.type==="체험"&&x.title===target.experience))))
    return () => location.assign("/place/"+encodeURIComponent(placeId)+(target.experience?"?experience="+encodeURIComponent(target.experience)+"#program":target.type==="program"?"#program":""));
  if (region && regionSearch && items.some(p=>p.region===region || p.regionKeys?.includes(region)))
    return () => regionSearch(region);
  return null;
}

export class Banner extends C {
  state = {index:0, play:!matchMedia("(prefers-reduced-motion: reduce)").matches};
  componentDidMount() {
    this.live=true;
    api("banners").then(rows=>{
      if(this.live)this.setState({rows,index:0});
    }).catch(()=>{if(this.live)this.setState({rows:[]});});
    // React 16.0 predates synthetic pointer events. Bind to the surface only.
    this.events={pointerdown:this.start,pointermove:this.track,pointerup:this.end,
      pointercancel:()=>{this.suppress=true;this.drag=null;}};
    for(const [type,fn] of Object.entries(this.events)) this.surface.addEventListener(type,fn);
    this.timer=setInterval(()=>{
      if (this.state.play && !this.hover && !this.drag && !document.hidden && !this.focused)
        this.move(1);
    },6500);
  }
  componentWillUnmount(){
    this.live=false;
    clearInterval(this.timer);
    for(const [type,fn] of Object.entries(this.events)) this.surface?.removeEventListener(type,fn);
  }
  move(n){this.setState(s=>{
    const size=(s.rows||slides).length;
    return {index:size?(s.index+n+size)%size:0};
  });}
  start = e => {
    if(e.button!==0 || e.isPrimary===false) return;
    this.suppress=false;
    this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    if(e.isTrusted)e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  track = e => {
    const d=this.drag;
    if(d && d.id===e.pointerId && Math.hypot(e.clientX-d.x,e.clientY-d.y)>8) this.suppress=true;
  };
  end = e => {
    const d=this.drag;
    if(!d || d.id!==e.pointerId) return;
    this.track(e);
    this.drag=null;
    const dx=e.clientX-d.x;
    if(Math.abs(dx)>=45 && Math.abs(dx)>Math.abs(e.clientY-d.y)) this.move(dx>0?-1:1);
  };
  arrow(n){
    return btn(h("svg",{viewBox:"0 0 24 24",width:22,height:22,fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},
      h("path",{d:n<0?"M15 5 8 12l7 7":"M9 5l7 7-7 7"})),
      ()=>this.move(n),"bannerArrow "+(n<0?"previous":"next"),{"aria-label":t(n<0?"이전 배너":"다음 배너")});
  }
  render(){
    const {index,play,rows=slides}=this.state,slide=rows[index];
    if(!slide)return null;
    const follow=destination(slide.target,this.props);
    return h("div",{className:"banner compact",
      // 답이 오기 전에는 자리만 잡아 아래 내용이 밀리지 않게 한다. 숨긴 동안에는 초점도 가지 않는다.
      style:this.state.rows?undefined:{visibility:"hidden"},
      onMouseEnter:e=>{this.hover=!e.nativeEvent?.sourceCapabilities?.firesTouchEvents;},
      onMouseLeave:()=>{this.hover=false;}},
      h("div",{className:"track",style:{transform:`translateX(-${index*100}%)`},"aria-hidden":true},
        rows.map(s=>h("div",{className:"slide",key:s.id||s.image},
          h("img",{src:s.image.startsWith("data:")?s.image:"/assets/"+s.image+(s.image.endsWith(".svg")?"":".jpg"),alt:"",draggable:false,onError:e=>{e.currentTarget.hidden=true;}})))),
      h("div",{className:"banner-copy"},h("h2",null,slide.title),h("p",null,slide.text)),
      h(follow?"button":"div",{className:"bannerSurface",type:follow?"button":undefined,
        "aria-label":follow?t(slide.title):undefined,ref:el=>{this.surface=el;},
        onFocus:()=>{this.focused=true;},onBlur:()=>{this.focused=false;},
        onClick:follow?e=>{if(!this.suppress || e.detail===0) follow();}:undefined}),
      this.arrow(-1),this.arrow(1),
      h("div",{className:"banner-controls row"},
        h("small",null,`${index+1} / ${rows.length}`),
        btn(play?"Ⅱ":"▶",()=>this.setState({play:!play}),"iconbtn",{"aria-label":t("자동재생 전환"),"aria-pressed":play})));
  }
}
