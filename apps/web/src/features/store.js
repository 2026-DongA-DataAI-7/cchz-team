import {Post} from "./postEditor.js";
import {Gallery} from "./gallery.js";
import {h,C,api,local,store,btn,icon,row,pill,SafeImage,photoFallback} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {point} from "../shared/geo.js";
import {KakaoMap} from "./map.js";

export function decodeProductId(raw){
  try{return decodeURIComponent(raw);}catch{return null;}
}
export const won=n=>Number(n).toLocaleString("ko-KR")+t("원");
export const orderState=s=>t(({requested:"주문 요청",accepted:"판매자 수락",declined:"판매자 거절"})[s]);
const section=(name,...kids)=>h("section",{className:"shopPart"},h("h2",null,t(name)),...kids);
const chips=list=>row(...list.filter(Boolean).map((v,i)=>h("span",{className:"shopChip",key:i,translate:"no"},v)));
// Approximate text width in em. CSS uses it to shrink a long name onto one line.
export const ems=s=>Math.max(1,[...s].reduce((n,c)=>n+(/[\u1100-\uffff]/.test(c)?.9:c===" "?.25:.62),0)).toFixed(1);
export const photo=(src,title)=>h(SafeImage,{src,alt:title,fallback:photoFallback({group:"스토어"})});
const fold=(label,...body)=>h("details",null,h("summary",null,t(label)),...body);
export class Store extends C{
  state={q:"",cat:"",sort:"popular",saved:false,dense:local("store-dense",false)===true};
  componentDidMount(){
    this.load();
    this.timer=setInterval(async()=>{
      if(!this.state.checkout||this.state.busy||document.hidden||this.refreshing)return;
      this.refreshing=true;
      try{await this.load(false,true);}finally{this.refreshing=false;}
    },10000);
    this.watch=()=>{const dock=this.buyBox?.getBoundingClientRect().bottom<0;if(dock!==this.state.dock)this.setState({dock});};
    window.addEventListener("scroll",this.watch,{passive:true});
  }
  componentDidUpdate(prev){if(prev.id!==this.props.id||prev.user?.id!==this.props.user?.id)this.load();}
  componentWillUnmount(){clearInterval(this.timer);this.seq=null;window.removeEventListener("scroll",this.watch);}
  async load(reset=true,background=false){
    const token=this.seq=Symbol(),id=this.props.id;
    if(reset)this.setState({data:null,index:0,dock:false,checkout:false,quantity:1,note:"",question:"",receipt:null,msg:"",seller:false,busy:false});
    try{
      const data=await api("store"+(id?"?id="+encodeURIComponent(id):""));
      if(this.seq!==token||background&&this.state.busy)return;
      const soldOut=this.state.checkout&&data.item?.stock===0;
      this.setState(soldOut?{data,checkout:false,msg:"품절"}:{data});
    }catch(e){if(this.seq===token&&!background)this.setState({msg:e.message,data:null,checkout:false});}
  }
  async act(body,done){
    if(!this.props.user)return this.props.login();
    if(this.state.busy)return;
    const token=this.seq=Symbol();
    this.setState({busy:true,msg:""});
    try{
      const result=await api("store",{id:this.props.id,...body});
      if(this.seq!==token)return;
      this.setState({...done(result),busy:false});
      await this.load(false);
    }catch(e){if(this.seq===token){this.setState({msg:e.message,busy:false});await this.load(false);}}
  }
  grid(items,dense){
    return h("div",{className:"shopGrid"+(dense?" dense":"")},items.map(p=>btn([
      photo(p.image,p.title),h("small",{key:"co"},p.company," · ",p.category),
      h("strong",{key:"name",translate:"no",title:p.title,style:{"--ems":ems(p.title)}},p.title),h("b",{key:"price"},won(p.price),!p.stock&&h("em",null,t("품절")))
    ],()=>this.props.select(p.id),"shopTile",{key:p.id})));
  }
  list({items,orders,policy}){
    const {q,cat,sort,saved,dense}=this.state;
    const match=s=>s.toLowerCase().replace(/\s/g,"");
    const categories=[...new Set(items.map(p=>p.category))];
    const selected=categories.includes(cat)?cat:"";
    const results=items.filter(p=>(!selected||p.category===selected)&&(!saved||p.liked)&&match([p.company,p.title,p.category].join(" ")).includes(match(q)));
    // The API lists products in registration order.
    if(sort==="newest")results.reverse();
    else results.sort((a,b)=>sort==="asc"?a.price-b.price:sort==="desc"?b.price-a.price:b.popularity-a.popularity||b.likes-a.likes);
    const view=(label,value)=>btn(label,()=>{store("store-dense",value);this.setState({dense:value});},"pill"+(dense===value?" active":""),{"aria-pressed":dense===value});
    return h("div",null,h("h1",null,t("스토어")),h("p",null,t(policy)),
      orders.length>0&&fold(t("내 주문 요청")+" · "+orders.length,orders.map(o=>h("p",{key:o.id},o.title," × ",o.quantity," · ",won(o.total)," · ",orderState(o.status)))),
      h("div",{className:"shopTools"},
        h("input",{type:"search",placeholder:t("상품명 또는 판매자 검색"),value:q,onChange:e=>this.setState({q:e.target.value})}),
        h("select",{"aria-label":t("정렬"),value:sort,onChange:e=>this.setState({sort:e.target.value})},
          [["popular","인기순"],["newest","최신 등록순"],["asc","낮은 가격순"],["desc","높은 가격순"]].map(([v,k])=>h("option",{value:v,key:v},t(k))))),
      row(pill(t("전체"),()=>this.setState({cat:""}),!selected),categories.map(c=>pill(c,()=>this.setState({cat:c}),selected===c)),
        this.props.user&&pill(t("찜한 상품"),()=>this.setState({saved:!saved}),saved)),
      h("div",{className:"row shopView"},h("h3",{"aria-live":"polite"},t("상품")," ",results.length),view("크게 보기",false),view("많이 보기",true)),
      results.length?this.grid(results,dense):h("div",{className:"shopEmpty"},icon("bag"),h("h2",null,t(items.length?"조건에 맞는 상품이 없어요.":"판매 중인 상품이 없어요.")),
        items.length?btn(t("초기화"),()=>this.setState({q:"",cat:"",saved:false})):h("p",null,t("입점 상품은 승인 후 표시됩니다."))));
  }
  actions(p){
    const s=this.state;
    const valid=Number.isInteger(+s.quantity)&&+s.quantity>0&&+s.quantity<=Math.min(99,p.stock);
    const member=()=>!this.props.user?this.props.login():this.setState({checkout:true,requestId:crypto.randomUUID?.()||crypto.getRandomValues(new Uint32Array(4)).join("-"),receipt:null,msg:""});
    return h("div",{className:"shopActions"+(s.dock?" docked":"")},
      s.dock&&h("strong",null,p.title," · ",won(p.price)),
      s.receipt&&h("p",{role:"status"},t("주문 요청 완료")," · ",won(s.receipt.total)," · ",t("판매자 확인 대기")),
      s.msg&&h("p",{role:"status"},t(s.msg)),
      s.checkout&&h("div",null,h("label",null,t("수량"),h("input",{type:"number",min:1,max:Math.min(99,p.stock),value:s.quantity,onChange:e=>this.setState({quantity:e.target.value})})),
        h("textarea",{maxLength:500,placeholder:t("요청사항"),value:s.note,onChange:e=>this.setState({note:e.target.value})}),
        h("p",null,t("결제 없이 판매자에게 요청을 보냅니다.")),
        row(btn(t("취소"),()=>this.setState({checkout:false}),"btn",{disabled:s.busy}),
          btn((valid?won(p.price*s.quantity)+" · ":"")+t("주문 요청"),()=>this.act({action:"order",price:p.price,revision:p.revision,quantity:Number(s.quantity),accept:true,note:s.note,requestId:s.requestId},receipt=>({receipt,checkout:false,note:"",quantity:1})),"btn primary",{disabled:s.busy||!valid}))),
      !s.checkout&&row(btn(icon("heart"),()=>this.act({action:"like",value:!p.liked},()=>({})),"btn shopHeart",{"aria-label":t("찜"),"aria-pressed":p.liked,disabled:s.busy}),
        btn(t(p.stock?"구매하기":"품절"),member,"btn primary",{disabled:!p.stock||s.busy})));
  }
  detail({item:p,place,seller,related,reviews,policy,questions}){
    const s=this.state,n=p.images.length,i=s.index%n||0;
    const other=seller.items.filter(x=>x.id!==p.id),photos=reviews.flatMap(r=>r.images||[]);
    const otherIds=new Set(other.map(x=>x.id));
    related=related.filter(x=>x.id!==p.id&&!otherIds.has(x.id));
    const move=delta=>this.setState({index:(i+n+delta)%n});
    const copy=async()=>{try{await navigator.clipboard.writeText(place.address);this.setState({msg:"주소 복사 완료"});}catch{this.setState({msg:"주소를 직접 선택해 복사하세요."});}};
    return h("div",null,h("div",{className:"shopHero"},
      h("div",{className:"storeMedia"},
      h("div",{className:"shopGallery"},photo(p.images[i],p.title),n>0&&h("div",null,n>1&&btn("‹",()=>move(-1),"",{"aria-label":t("이전 사진")}),i+1," / ",n,n>1&&btn("›",()=>move(1),"",{"aria-label":t("다음 사진")}))),
      n>5&&h(Gallery,{key:p.id,product:true,place:{gallery:p.images},select:index=>this.setState({index})})),
      h("div",{className:"shopBuy",ref:el=>this.buyBox=el},h("small",null,p.category),h("h1",{translate:"no"},p.title),h("b",{className:"shopPrice"},won(p.price)),h("p",null,t("재고")," ",p.stock),
        h("span",{className:"shopChip"},t("나들이 중개")),h("p",null,t(policy)),
        btn([h("strong",{key:"seller"},seller.name,"  ",s.seller?"−":"+"),h("small",{key:"metrics"},t("상품")," ",seller.count," · ",t("사업장 후기")," ",reviews.length," · ",t("찜")," ",seller.likes)],()=>this.setState({seller:!s.seller}),"shopSeller",{"aria-expanded":s.seller}),
        this.actions(p))),
      s.seller&&section("판매자 상품",h("p",null,place.description),btn(t("사업장 소개 보기"),()=>this.props.open(place.id)),this.grid(seller.items)),
      section("사업장 후기",reviews.length?h("strong",null,(reviews.reduce((a,r)=>a+Number(r.score),0)/reviews.length).toFixed(1)," / 5 · ",reviews.length):t("리뷰 없음"),
        h("div",{className:"shopStrip"},photos.map((src,j)=>h("img",{src,key:j,alt:t("포토 후기"),loading:"lazy",decoding:"async"}))),
        reviews.slice(0,3).map((r,j)=>h("p",{key:j},r.score," / 5 · ",r.text))),
      section("상품 상세 소개",p.blocks?.length?h(Post,{item:p}):h("p",{className:"shopText",translate:"no"},p.description?.slice(0,150)),
        ((!p.blocks?.length&&p.description?.length>150)||n>1)&&fold("상세정보 더보기",!p.blocks?.length&&h("p",{className:"shopText",translate:"no"},p.description?.slice(150)),chips([p.category,p.company]),p.images.slice(1).map((src,j)=>h("img",{key:j,src,alt:p.title,loading:"lazy"})))),
      section("사업장 위치",h("h3",null,place.name),place.address&&row(place.address,btn(t("주소 복사"),copy)),
        point(place)&&this.props.mapKey?h(KakaoMap,{points:[place],mapKey:this.props.mapKey}):h("p",null,t("지도를 표시할 수 없어요.")),chips([place.facilities,place.parking])),
      ...[["포함 사항",p.included],["불포함 사항",p.excluded]].map(([key,list])=>section(key,list?.length?chips(list):t("미등록"))),
      fold("1:1 문의",questions.map(q=>h("p",{key:q.id},q.text," · ",q.answer||t("답변 대기"))),
        h("textarea",{placeholder:t("판매자에게 문의하기"),value:s.question,maxLength:500,onChange:e=>this.setState({question:e.target.value})}),
        btn(t("문의 보내기"),()=>this.act({action:"ask",text:s.question},()=>({question:""})),"btn",{disabled:s.busy||!s.question.trim()})),
      fold("유의 사항",p.caution||t("미등록")),fold("환불 정책",p.refund||t("미등록")),
      other.length>0&&section("이 사업자의 다른 상품",this.grid(other)),
      related.length>0&&section("관련 상품",this.grid(related)));
  }
  render(){
    const {data,msg}=this.state;
    return h("div",{className:"shop475"+(this.props.covered?" covered":"")},this.props.id&&btn(t("스토어 목록"),()=>this.props.select(null)),
      !data?h("p",{role:"status"},t(msg||"불러오는 중")):data.item?this.detail(data):this.list(data));
  }
}
