// 여행 도우미를 여는 버튼. 창을 접었으면 라니 얼굴만 남긴 동그라미로 보인다.
// 휴대폰에서는 아래로 읽는 동안 비켜 있다가 위로 올리면 돌아온다.
import {btn,C,h} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {raniFace} from "../features/rani.js";
// 맨 위에서는 늘 보인다. 손이 조금 떨린 것은 움직인 것으로 보지 않는다.
const TOP=80,STEP=12;
export class AssistantButton extends C {
  state={away:false};
  last=0;
  scroll=()=>{
    const y=window.scrollY,moved=y-this.last;
    if(y>TOP&&Math.abs(moved)<STEP)return;
    this.last=y;
    const away=y>TOP&&moved>0;
    if(away!==this.state.away)this.setState({away});
  };
  componentDidMount(){
    this.last=window.scrollY;
    window.addEventListener("scroll",this.scroll,{passive:true});
  }
  // 창을 막 닫았으면 돌아갈 버튼이 보여야 한다.
  componentDidUpdate(old){
    if(old.open&&!this.props.open&&this.state.away)this.setState({away:false});
  }
  componentWillUnmount(){window.removeEventListener("scroll",this.scroll);}
  render(){
    const {folded,toggle}=this.props;
    return btn([raniFace(),h("span",null,t("여행 도우미"))],toggle,
      "assistant-button"+(folded?" folded":"")+(this.state.away?" away":""),{"aria-label":t("여행 도우미")});
  }
}
