import { C, btn, icon } from "../shared/ui.js";
import { t } from "../shared/locale.js";

export class BackToTop extends C {
  state={visible:false};
  measure=()=>{
    const visible=window.scrollY>(document.querySelector(".topbar")?.offsetHeight||80);
    if(visible!==this.state.visible)this.setState({visible});
  };
  componentDidMount(){
    this.measure();
    window.addEventListener("scroll",this.measure,{passive:true});
    window.addEventListener("resize",this.measure);
  }
  componentWillUnmount(){
    window.removeEventListener("scroll",this.measure);
    window.removeEventListener("resize",this.measure);
  }
  render(){
    return this.state.visible && !this.props.covered
      ? btn([icon("arrow-up"),t("맨 위로")],()=>window.scrollTo({top:0,
          behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}),"backToTop")
      : null;
  }
}
