import {C} from "../shared/ui.js";
// 누르면 칸 바로 아래에 창이 뜨는 칸. 아래가 좁으면 위에 뜬다. 여행 지역과 방문 시각이 함께 쓴다.
// 물려받은 쪽은 창이 닫힐 때 부를 toggled를 둔다.
export class PopField extends C{
  componentDidMount(){this.pop.addEventListener("toggle",this.toggled);}
  componentWillUnmount(){this.pop?.removeEventListener("toggle",this.toggled);this.unwatch();}
  setButton=el=>{if(el)this.button=el;};
  setPop=el=>{if(el)this.pop=el;};
  // 목록이나 화면이 움직여 칸이 창에서 떨어지면 닫는다. 열기 직전의 스크롤이 늦게 알려져도 칸이 그대로면 두고 본다.
  moved=()=>{if(Math.abs(this.button.getBoundingClientRect().top-this.top)>1)this.done();};
  unwatch(){window.removeEventListener("scroll",this.moved,true);window.removeEventListener("resize",this.done);}
  done=()=>{if(this.pop.matches(":popover-open"))this.pop.hidePopover();};
  // width를 주면 칸의 너비로 창의 너비를 정한다.
  show(width){
    const {pop,button}=this;
    pop.showPopover();
    const r=button.getBoundingClientRect(),below=r.bottom+4,fits=below+pop.offsetHeight<=innerHeight-8;
    this.top=r.top;
    if(width)pop.style.width=width(r)+"px";
    pop.style.left=Math.max(8,Math.min(r.left,innerWidth-pop.offsetWidth-8))+"px";
    pop.style.top=(fits?below:Math.max(8,r.top-pop.offsetHeight-4))+"px";
    window.addEventListener("scroll",this.moved,true);
    window.addEventListener("resize",this.done);
  }
}
