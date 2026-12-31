import { h,C,btn,icon,api,photo } from '../shared/ui.js';
import { point,nearby,distanceText,eligible } from '../shared/geo.js';
import { space,cosine,mean } from '../shared/vectors.js';
import {Availability} from './cards.js';
import { t } from '../shared/locale.js';
import { rating } from './reviews.js';
import { isOperating,photoFirst } from '../shared/placePolicy.js';
import { memoLast } from '../shared/memo.js';
import { todayInKorea } from '../shared/festival.js';
import { Modal } from '../shared/modal.js';
import { locationAgreed,agreeLocation,refuseLocation,onLocationRefused,LocationTerms } from './locationConsent.js';
// Current location only lives in this page's memory. No localStorage, cookies or background tracking.
let origin=null, status='',pending=false,sequence=0;const listeners=new Set();
const snapshot=()=>({origin,status,pending});
function publish(){for(const fn of listeners)fn(snapshot());}
export const currentLocation=()=>origin;
// 위치가 바뀌거나 지워질 때마다 알린다. 돌려준 함수를 부르면 그만 알린다.
export function watchLocation(fn){const listen=x=>fn(x.origin);listeners.add(listen);return ()=>listeners.delete(listen);}
export function clearLocation(){sequence++;origin=null;status='';pending=false;publish();}
export function setLocation(p){const c=point(p);if(!c)return;sequence++;origin={...c,manual:true,label:p.label||'직접 지정 위치'};pending=false;status='';publish();}
export function forgetLocation(){refuseLocation();clearLocation();}
// 동의를 거두면 찾고 있던 위치와 찾아 둔 현재 위치를 버린다. 주소로 정한 위치는 동의와 관계없다.
onLocationRefused(()=>{if(pending||origin&&!origin.manual)clearLocation();});
export function requestLocation(){if(pending||!locationAgreed())return;const n=++sequence;pending=true;status='';publish();const done=(p,msg)=>{if(n!==sequence)return;origin=p;status=msg;pending=false;publish();};if(!navigator.geolocation){done(null,'이 브라우저에서는 위치를 확인할 수 없어요.');return;}try{navigator.geolocation.getCurrentPosition(p=>{const c=point({lat:p.coords.latitude,lng:p.coords.longitude});done(c?{...c,accuracy:p.coords.accuracy,label:'현재 위치'}:null,c?'':'위치 좌표가 올바르지 않아요.');},e=>done(null,e.code===1?'위치 접근이 거부됐어요. 주소를 직접 지정할 수 있어요.':e.code===3?'위치 확인 시간이 초과됐어요.':'현재 위치를 확인하지 못했어요.'),{enableHighAccuracy:false,timeout:10000,maximumAge:0});}catch{done(null,'위치 접근을 사용할 수 없어요.');}}
// 화면에는 버튼 하나만 두고, 위치는 모달에서 정한다. 브라우저의 허용 창은 "현재 위치 사용"을 눌러야 뜬다.
// 위치정보 이용에 동의했고 브라우저도 이미 허용했으면 다시 묻지 않고 바로 위치를 찾는다.
// ask를 주면 정한 위치가 없을 때 바로 시작하고, 정하지 않고 닫으면 onCancel을 부른다.
export class LocationControl extends C{
  state={...snapshot(),open:false,address:"",matches:[],error:""};alive=false;
  componentDidMount(){
    this.alive=true;
    this.listen=x=>{
      // 묻지 않고 찾다가 실패하면 모달을 띄워 이유를 알리고 주소로 찾게 한다.
      const failed=this.direct&&!x.pending&&!x.origin&&!!x.status;
      if(!x.pending)this.direct=false;
      this.setState({...x,...(x.origin?closed:failed?{open:true}:{})});
      this.props.onChange?.(x.origin);
    };
    listeners.add(this.listen);this.props.onChange?.(origin);
    if(this.props.ask&&!origin)this.start();
  }
  componentWillUnmount(){this.alive=false;listeners.delete(this.listen);}
  start=async()=>{
    if(!origin&&locationAgreed()&&await allowedBefore()){
      if(!this.alive||origin)return;
      this.direct=true;
      return requestLocation();
    }
    if(this.alive)this.setState({open:true});
  };
  close=()=>{this.setState(closed);if(!this.state.origin)this.props.onCancel?.();};
  async lookup(){
    const address=this.state.address;
    if(this.state.busy||!address.trim())return;
    this.setState({busy:true,matches:[],error:""});
    try{
      const {matches}=await api("location/address",{address});
      if(this.alive&&this.state.address===address)this.setState({matches,error:matches.length?"":"주소를 찾지 못했어요."});
    }catch(e){if(this.alive)this.setState({error:e.message});}
    finally{if(this.alive)this.setState({busy:false});}
  }
  modal(){
    const s=this.state,note=s.error||s.status,agreed=locationAgreed();
    return h(Modal,{key:"modal",title:"어디 주변을 찾을까요?",close:this.close,className:"locationModal"},
      agreed?h("p",null,t("정한 위치는 저장하지 않아요. 화면을 닫으면 사라져요.")):h(LocationTerms),
      btn([icon("current-location"),t(s.pending?"위치 확인 중…":agreed?"현재 위치 사용":"동의하고 현재 위치 사용")],
        ()=>{if(!agreed)agreeLocation();requestLocation();},"btn primary",{disabled:s.pending}),
      h("small",{className:"hint"},t("브라우저가 물어보면 허용을 눌러 주세요.")),
      h("label",null,t("주소로 찾기"),h("div",{className:"row"},
        h("input",{value:s.address,placeholder:t("예: 경주시 황남동"),onChange:e=>this.setState({address:e.target.value,matches:[],error:""}),
          onKeyDown:e=>{if(e.key==="Enter"&&!e.nativeEvent?.isComposing){e.preventDefault();this.lookup();}}}),
        btn(t("주소 검색"),()=>this.lookup(),"btn",{disabled:s.busy||!s.address.trim()}))),
      s.matches.length>0&&h("div",{className:"matches"},...s.matches.map((p,i)=>
        btn(p.address,()=>setLocation({...p,label:p.address}),"btn",{key:i}))),
      note&&h("small",{role:"alert"},t(note)),
      h("footer",null,agreed&&btn(t("위치정보 이용 동의 철회"),()=>{forgetLocation();this.close();},"textlink"),btn(t("닫기"),this.close)));
  }
  render(){
    const s=this.state,{label="위치 설정",noClear}=this.props;
    return [h("div",{key:"control",className:"location45-control"},
      h("div",{className:"row wrap"},
        btn([icon("current-location"),t(s.pending?"위치 확인 중…":s.origin?"위치 변경":label)],this.start,"btn primary",{"aria-haspopup":"dialog",disabled:s.pending}),
        s.origin&&!noClear&&btn(t("위치 사용 해제"),clearLocation,"textlink"),
        s.origin&&h("small",null,s.origin.label,s.origin.accuracy!=null?" · "+t("정확도 약")+" "+Math.round(s.origin.accuracy)+"m":""))),
      s.open&&this.modal()];
  }
}
const allowedBefore=async()=>{
  try{return (await navigator.permissions.query({name:"geolocation"})).state==="granted";}
  catch{return false;}
};
const closed={open:false,address:"",matches:[],error:""};
export function nearbyTaste(items,origin,km,prefs,favs){const rows=nearby(items,origin,km);if(!rows.length||!prefs?.enabled||(!prefs.tags?.length&&!favs?.length))return rows;const near=new Set(rows.map(r=>r.p.id)),saved=new Set(favs);const {vectors,query}=space(rows.map(r=>r.p).concat(items.filter(p=>saved.has(p.id)&&!near.has(p.id)&&eligible(p))));const taste=mean([[query(prefs?.enabled?prefs.tags:[]),1],...(favs||[]).map(id=>[vectors.get(id),1])]);if(!taste)return rows;return rows.map(r=>({...r,taste:cosine(vectors.get(r.p.id),taste)||0})).sort((a,b)=>b.taste-a.taste||a.d-b.d);}
export function MiniPlace({p,d,open,action,tags=[]}){const match=(p.tags||[]).filter(x=>tags.includes(x)).slice(0,3);return h('article',{className:'mini45'},photo(p),h('div',{className:'mini45-info'},h('small',null,p.group||p.category,p.demo?' · 시연':''),h('button',{className:'mini45-name',onClick:()=>open?open(p.id):location.assign('/place/'+encodeURIComponent(p.id))},p.name),rating(p.rating),match.length>0&&h('small',{className:'match45'},match.map(x=>'#'+t(x)).join(' ')),!isOperating(p)&&h('small',{className:'stateNote'},t('휴업 중')),h(Availability,{item:p}),h('small',null,(p.price??p.displayPrice)!=null?Number(p.price??p.displayPrice).toLocaleString()+'원':'가격 미확인',d!=null?' · '+distanceText(d)+' (직선)':'')),action);}
export function nearbyRows(items,{origin,km,sort},prefs,favs){
  return photoFirst(sort==="taste"?nearbyTaste(items,origin,km,prefs,favs):nearby(items,origin,km),{of:x=>x.p});
}
// 취향과 맞는 곳이 하나도 없으면 목록은 거리순 그대로다. 그때는 이름도 거리순으로 적고 이유를 알린다.
export const byTaste=(sort,prefs,rows)=>sort==="taste"&&!!prefs?.enabled&&rows.some(x=>x.taste>0);
export const tasteNote=(sort,prefs,favs,rows)=>sort!=="taste"||!prefs?.enabled||!rows.length||byTaste(sort,prefs,rows)?"":
  prefs.tags?.length||favs?.length?"취향과 맞는 곳이 없어 가까운 순으로 보여드려요.":"취향을 고르면 맞는 곳부터 보여드려요.";
// 긴 주소는 시·도를 빼고 보여 준다. 전체 주소는 title에 남는다.
const shortPlace=label=>{const w=String(label||"").split(" ");return w.length>2&&/(시|도)$/.test(w[0])?w.slice(1).join(" "):t(label||"");};
const RADII=[1,3,5,10,30,50];
// slim은 발견 화면의 한 줄, map은 홈 화면의 동네 지도다. 둘 다 이름표의 X로 위치를 끄고, 정렬은 맞춤 추천을 켰는지에 따라 저절로 정해진다.
export class NearbyPanel extends C {
  state={origin:currentLocation(),km:10,sort:this.props.taste&&this.props.prefs?.enabled?"taste":"distance"};
  componentDidUpdate(prev){
    if(!this.props.filter&&this.props.taste&&prev.prefs?.enabled!==this.props.prefs?.enabled)
      this.setState({sort:this.props.prefs?.enabled?"taste":"distance"});
  }
  rowsFor=memoLast((items,origin,km,sort,prefs,favs)=>nearbyRows(items,{origin,km,sort},prefs,favs));
  unplaced=memoLast(items=>items.filter(x=>eligible(x)&&!point(x)).length);
  change=patch=>{
    if(this.props.onFilter)this.props.onFilter(patch);
    else this.setState(patch);
  };
  render(){
    const p=this.props,s=p.filter||this.state,base=p.anchor||s.origin,art=p.slim||p.map;
    const rows=p.rows??this.rowsFor(p.items,base,s.km,s.sort,p.prefs,p.favs,todayInKorea())
      .filter(x=>x.p.id!==p.anchor?.id);
    const note=tasteNote(s.sort,p.prefs,p.favs,rows);
    const missing=this.unplaced(p.items,todayInKorea());
    const head=[
      h("h2",null,p.title||t("내 주변 문화 콘텐츠")),
      p.slim&&!point(base)&&h("small",{className:"lead411"},t("지금 있는 곳에서 가까운 한옥, 공방, 찻집을 찾아드려요")),
      // 켜 둔 위치의 이름표. 안의 X로 위치 사용을 끈다.
      art&&point(base)&&h("span",{className:"here411"},icon("map-pin"),
        h("b",{title:base.label},shortPlace(base.label)||t("현재 위치")),
        h("button",{type:"button",onClick:clearLocation,"aria-label":t("위치 사용 해제"),title:t("위치 사용 해제")},icon("x"))),
    ];
    return h("section",{className:"nearby45"+(p.slim?" slim411":p.map?" map413":"")},
      p.slim&&h("img",{src:"/assets/nearby-hanok.png",alt:"",width:160,height:122}),
      p.map&&h("img",{src:"/assets/nearby-map.png",alt:"",width:346,height:210}),
      ...(p.map?[h("div",{key:"head",className:"head413"},...head)]:head),
      p.map&&!point(base)&&h("small",{className:"lead411"},t("얼마나 가까운 곳을 찾을까요?")),
      // 지도판은 위치를 정하기 전에도 반경을 고를 수 있다.
      p.map&&h("div",{className:"km413",role:"group","aria-label":t("반경")},
        ...RADII.map(k=>h("button",{key:k,type:"button","aria-pressed":s.km===k,onClick:()=>this.change({km:k})},k+"km"))),
      !p.anchor&&h(LocationControl,{label:"내 주변 찾기",noClear:art,onChange:origin=>this.change({origin})}),
      // slim은 위치를 정해야 반경이 나온다.
      !p.map&&(!p.slim||point(base))&&h("div",{className:"row wrap"},
        h("label",null,t("반경")," ",h("select",{value:s.km,onChange:e=>this.change({km:Number(e.target.value)})},
          ...RADII.map(k=>h("option",{key:k,value:k},k+"km")))),
        !p.slim&&h("select",{"aria-label":t("주변 추천 정렬"),value:s.sort,onChange:e=>this.change({sort:e.target.value})},
          h("option",{value:"distance"},t("가까운 거리순")),h("option",{value:"taste",disabled:!p.prefs?.enabled},t("취향 일치순")))),
      !point(base)?!art&&h("small",{role:"status"},t(p.anchor?"위치를 확인할 수 없어요.":"위치를 설정하면 가까운 콘텐츠를 찾아드려요.")):
        h("small",{role:"status","aria-live":"polite"},
          !art&&[t("기준 위치")," · ",base.label||base.name||t("현재 위치")," · "],
          // 이름표는 주소를 줄여 보이므로 홈에서는 직접 지정한 전체 주소를 여기에 적는다.
          p.map&&base.manual&&[base.label," · "],
          art&&base.accuracy!=null&&[t("정확도 약")," ",Math.round(base.accuracy),"m · "],s.km,"km · ",
          !p.slim&&[t(byTaste(s.sort,p.prefs,rows)?"취향 일치순":"가까운 거리순")," · "],
          t("검색 결과")," ",rows.length,t("곳"),missing>0&&[" · ",t("좌표 미확인")," ",missing,t("곳")]),
      !p.slim&&point(base)&&note&&h("small",{className:"tasteNote"},t(note)),
      point(base)&&!rows.length&&h("p",null,t(missing&&missing===p.items.filter(eligible).length?
        "위치가 확인된 장소가 없어요.":"주변에 표시할 장소가 없어요.")),
      !p.filter&&rows.length>0&&h("div",{className:"nearby45-list"},
        ...rows.slice(0,p.limit||5).map(({p,d})=>h(MiniPlace,{key:p.id,p,d,open:this.props.open,tags:this.props.prefs?.enabled?this.props.prefs.tags:[]}))));
  }
}
// 검색 결과를 반경으로만 거른다. 순서는 결과 위의 정렬 하나가 정한다.
export class NearbyFilter extends C{
  state={enabled:!!this.props.value,origin:currentLocation(),km:this.props.value?.km||10};
  componentDidUpdate(prev){
    // 조건 초기화처럼 밖에서 필터를 지우면 버튼도 끈다. 위치만 해제했을 때는 다시 정할 수 있게 둔다.
    const {value,reset}=this.props;
    if(this.state.enabled&&!value&&(prev.reset!==reset||prev.value&&currentLocation()))this.setState({enabled:false});
    // 뒤로 가기로 조건이 돌아오면 버튼과 반경도 맞춘다.
    if(value&&value!==prev.value&&(!this.state.enabled||this.state.km!==value.km))this.setState({enabled:true,origin:value.origin,km:value.km});
  }
  send(patch){
    // 다시 열었을 때 같은 위치를 알려 오는 것은 변경이 아니다.
    if('origin' in patch&&patch.origin===this.state.origin)return;
    const next={...this.state,...patch};
    this.setState(patch);
    this.props.onChange(next.enabled&&next.origin?{origin:next.origin,km:next.km}:null);
  }
  render(){
    const s=this.state;
    return h('div',{className:'nearby45-filter'},
      btn(t(s.enabled?'내 주변 검색 끄기':'내 주변 검색'),()=>this.send({enabled:!s.enabled}),s.enabled?'btn primary':'btn'),
      s.enabled&&h('div',null,
        h(LocationControl,{ask:true,onCancel:()=>this.setState({enabled:false}),onChange:origin=>this.send({origin})}),
        h('div',{className:'row wrap'},
          h('select',{'aria-label':t('반경'),value:s.km,onChange:e=>this.send({km:Number(e.target.value)})},
            ...RADII.map(k=>h('option',{key:k,value:k},k+'km'))),
          h('small',null,t('위치가 확인된 장소만 찾아요.')))));
  }
}
