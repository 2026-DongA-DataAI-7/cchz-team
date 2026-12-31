import {h,C,icon} from "../shared/ui.js";
// 치는 동안의 글자는 여기서만 갖는다. 화면 전체에는 검색하거나 입력 칸을 벗어날 때 한 번 알린다.
export class SearchBox extends C {
  state={text:this.props.draft};
  componentDidUpdate(prev){
    if(prev.draft!==this.props.draft&&this.props.draft!==this.state.text)this.setState({text:this.props.draft});
  }
  render(){
    const {draft,change,search}=this.props,{text}=this.state;
    return h("form",{className:"search",onSubmit:e=>{e.preventDefault();search(text);}},
      icon("search"),
      h("input",{
        value:text,
        onChange:e=>this.setState({text:e.target.value}),
        onBlur:()=>{if(text!==draft)change(text);},
        placeholder:"지역, 장소 또는 체험 검색",
        maxLength:500,
        "aria-label":"여행 검색",
      }),
      h("button",{type:"submit",className:"btn primary"},"검색"));
  }
}
