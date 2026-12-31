import {Post} from "/src/features/postEditor.js";
import {categoryFilter} from "/src/features/categoryFilter.js";
import {parentOf,classify,matchesCategory} from "/src/shared/categories.js";
import {t} from "/src/shared/locale.js";
import { h, C, btn, icon } from "/src/shared/ui.js";
import { dialog } from "/src/shared/dialog.js";

const photos = x => [...new Set([x.cover, ...(x.photos || []), ...(x.products || []).map(p=>p.image)].filter(Boolean))];
const category = x => [parentOf(x.category),classify(x)].filter(Boolean).map(k=>t(k)).join(" · ");
const value = v => v === null || v === undefined || v === "" ? "—" : String(v);
export class ContentReview extends C {
  state = { status:"", query:"", owner:null, index:0, busy:false };
  open = x => { this.setState({owner:x.owner,index:0}); window.scrollTo(0,0); };
  close = () => { this.setState({owner:null,index:0}); window.scrollTo(0,0); };
  async decide(x, approve) {
    if(this.state.busy || x.state!=="검토 중") return;
    await dialog({title: approve?"콘텐츠를 승인할까요?":"콘텐츠를 반려할까요?",description:x.name,action:approve?"승인":"반려",danger:!approve,submit:async()=>{
      this.setState({busy:true});
      try { await this.props.office.save("admin/publish",{owner:x.owner,review:x.reviewId,approve,action:approve?"approve":"reject"},true); }
      finally { this.setState({busy:false}); }
    }});
  }
  render() {
    const {rows,members,office}=this.props;
    const {status,query,owner,index,busy}=this.state;
    const business = x => members.find(m=>m.id===x.owner)?.company || members.find(m=>m.id===x.owner)?.loginId || "—";
    const x=rows.find(r=>r.owner===owner);
    const visible=rows.filter(r=>matchesCategory(r,this.state.child||this.state.group)&&(!status||r.state===status)&&[r.name,r.address,business(r),r.id,category(r)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
    if(!x) return h("section",{className:"reviewQueue43"},
      h("div",{className:"reviewToolbar43"},
        h("div",{className:"reviewFilters43",role:"group","aria-label":"심사 상태"},...[["","전체"],["검토 중","검토 중"],["게시 승인","승인"],["반려","반려"],["임시 저장","임시 저장"]].map(([v,label])=>btn(label+" ("+rows.filter(r=>!v||r.state===v).length+")",()=>this.setState({status:v}),"btn "+(v===status?"primary":""),{key:v,"aria-pressed":v===status}))),
        ...categoryFilter(this.state,v=>this.setState(v)),
        h("input",{className:"query",placeholder:"콘텐츠명, 사업자, 주소 검색",value:query,onChange:e=>this.setState({query:e.target.value})})),
      office.table(visible,{
        콘텐츠:r=>h("div",{className:"reviewThumbRow43"},photos(r)[0]?h("img",{className:"reviewThumb43",src:photos(r)[0],alt:r.name,loading:"lazy"}):h("span",{className:"reviewThumb43 empty43"},icon("compass")),h("div",null,h("strong",null,r.name),h("small",null,category(r)))),
        사업자:business,주소:r=>h("span",{className:"reviewAddress43"},value(r.address)),상태:r=>h("span",{className:"reviewState43", "data-state":r.state},r.state),관리:r=>btn("상세 검토",()=>this.open(r),"btn")
      }));
    const imgs=photos(x), at=Math.min(index,Math.max(0,imgs.length-1));
    const fields={사업자:business(x),분류:category(x),주소:x.address,지역:x.region,영업시간:x.hours,가격:x.displayPrice==null?null:x.displayPrice.toLocaleString("ko-KR")+"원",위도:x.lat,경도:x.lng,...(x.info||{})};
    const nav=()=>h("div",{className:"reviewImageNav43"},btn("‹",()=>this.setState({index:at-1}),"btn",{disabled:at===0,"aria-label":"이전 이미지"}),h("span",null,(at+1)+" / "+imgs.length),btn("›",()=>this.setState({index:at+1}),"btn",{disabled:at>=imgs.length-1,"aria-label":"다음 이미지"}));
    return h("section",{className:"reviewDetail43"},
      h("div",{className:"reviewDetailHead43"},btn("← 목록으로",this.close),h("h2",null,x.name),h("span",{className:"reviewState43","data-state":x.state},x.state)),
      h("div",{className:"reviewDetailGrid43"},
        h("div",{className:"reviewGallery43"},imgs.length?h("div",null,btn(h("img",{src:imgs[at],alt:x.name+" 이미지 "+(at+1)}),()=>this.lightbox?.showModal(),"reviewMainImage43",{"aria-label":"이미지 확대"}),nav(),h("div",{className:"reviewThumbnails43"},...imgs.map((src,i)=>btn(h("img",{src,alt:"이미지 "+(i+1),loading:"lazy"}),()=>this.setState({index:i}),"reviewThumbnail43",{key:i,"aria-pressed":i===at})))):h("div",{className:"reviewNoImage43"},"등록된 이미지가 없습니다.")),
        h("div",{className:"reviewFields43"},...Object.entries(fields).map(([k,v])=>h("div",{key:k},h("small",null,k),h("strong",null,value(v)))))),
      h("section",{className:"reviewSection43"},h("h3",null,"소개"),h(Post,{item:x})),
      h("section",{className:"reviewSection43"},h("h3",null,"등록 태그"),h("div",{className:"row wrap"},...(x.tags||[]).map(t=>h("span",{key:t,className:"tag"},"#"+t)),!(x.tags||[]).length&&h("small",null,"등록된 태그가 없습니다."))),
      h("section",{className:"reviewSection43"},h("h3",null,"체험 및 상품"),office.table(x.products||[],{유형:"type",이름:"title",설명:p=>h(Post,{item:p}),가격:p=>p.price==null?"—":p.price.toLocaleString("ko-KR")+"원",재고:p=>value(p.stock),소요시간:p=>p.duration==null?"—":p.duration+"분"})),
      x.state==="검토 중"&&h("div",{className:"reviewDecision43"},btn("반려",()=>this.decide(x,false),"btn",{disabled:busy}),btn("승인",()=>this.decide(x,true),"btn primary",{disabled:busy})),
      imgs.length>0&&h("dialog",{className:"reviewLightbox43",ref:e=>this.lightbox=e},h("div",{className:"reviewDetailHead43"},h("strong",null,x.name),btn("닫기",()=>this.lightbox.close())),h("img",{src:imgs[at],alt:x.name+" 이미지 "+(at+1)}),nav()));
  }
}
