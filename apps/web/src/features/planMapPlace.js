import {h,C,api,btn} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {latest} from "../shared/latest.js";
import {rating,stars} from "./reviews.js";
import {picture} from "./booking/summary.js";
// 크게 본 지도 옆에서 고른 곳의 사진, 별점, 리뷰를 보여 준다. 리뷰는 서버가 공개한 것만 읽고, 없으면 없다고 한다.
export const SHOWN=3;
export class BigPlace extends C{
  state={list:null,failed:false};
  asks=latest();
  componentDidMount(){this.load();}
  componentDidUpdate(prev){if(prev.place.id!==this.props.place.id)this.load();}
  componentWillUnmount(){this.asks();}
  async load(){
    const current=this.asks();
    this.setState({list:null,failed:false});
    try{
      const list=await api("reviews?place="+encodeURIComponent(this.props.place.id));
      if(current())this.setState({list:Array.isArray(list)?list:[]});
    }catch{
      if(current())this.setState({failed:true});
    }
  }
  render(){
    const {place:p,order,kind,back,open}=this.props,{list,failed}=this.state;
    return h("div",{className:"bigPlace"},
      btn(t("방문 순서로"),back,"textlink bigBack"),
      picture(p),
      h("h3",null,order&&h("span",{className:"stopOrder"},order),h("span",null,p.name)),
      h("small",null,[kind,p.address||p.region].filter(Boolean).join(" · ")),
      // 목록 자료의 별점이 아직 비어 있어도 리뷰가 왔으면 "리뷰 없음"이라고 적지 않는다.
      !(list?.length&&!p.rating?.count)&&rating(p.rating),
      failed&&h("p",{role:"status",className:"bigNote"},t("리뷰를 불러오지 못했어요.")),
      list&&list.length>0&&h("ul",{className:"bigReviews","aria-label":t("리뷰")},...list.slice(0,SHOWN).map(x=>h("li",{key:x.id},
        h("span",{className:"bigScore"},stars(Number(x.score)||0),h("small",null,String(x.at||"").slice(0,10))),
        h("p",{translate:"no"},x.text)))),
      btn(t("상세 보기"),()=>open(p.id),"btn"));
  }
}
