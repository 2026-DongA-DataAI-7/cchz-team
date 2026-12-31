import { h,C,btn,api,categoryIcon } from '../shared/ui.js';
import { point,distance,inside } from '../shared/geo.js';
import { photoFirst } from '../shared/placePolicy.js';
import { t,language } from '../shared/locale.js';
import { KakaoMap } from './map.js';
import { LocationControl,MiniPlace,currentLocation } from './nearby.js';
import { provinceOptions,provinceFor,areaFor,areaOptions,inArea } from '../shared/regions.js';
import { memoLast } from '../shared/memo.js';
import { RegionButtons,regionName,districtName } from './region/pick.js';
import { areaNow,keepArea } from './region/area.js';
import { GUIDED,layerFor } from './mapAreas.js';
import { Restart } from './search/picker.js';
import { inCategory } from './search/model.js';
import { parentOf,exploreTree,travelParents } from '../shared/categories.js';
const PAGE=60,none=[];
// 위치를 켰을 때 처음 보는 반경.
const NEAR_KM=10;
const blank={q:'',group:'전체',tags:none,region:'전체',bounds:null,km:0,shown:PAGE};
const regionsIn=memoLast(provinceOptions),districtsIn=memoLast(areaOptions);
// 상세를 보고 돌아왔을 때 되살릴 조건. 사용자의 현재 위치는 넣지 않는다.
const viewOf=({q,group,tags,region,bounds,km,shown,ids})=>({q,group,tags,region,bounds,km,shown,searched:!!ids});
export class MapExplore extends C{
  constructor(props){
    super(props);
    const {searched,...view}=props.view||{};
    // 고른 태그는 서버가 찾아 주므로 화면이 열리면 바로 찾는다.
    this.restoring=!!searched||!!view.tags?.length;
    // fit이 바뀔 때만 지도를 결과에 맞춘다. 검색어를 고치는 동안에는 지도를 움직이지 않는다.
    // 처음 열면 지도 탐색에서 앞서 고른 지역으로 시작한다.
    const region=this.guided(props)&&areaFor(props.view?view.region:areaNow('map'),props.items)||'전체';
    this.state={...blank,...view,region,origin:currentLocation(),sort:'distance',focus:null,ids:null,fit:0,error:'',busy:false,found:{}};
  }
  seq=0;alive=false;
  // 장소가 많을 때만 지역을 먼저 고르게 한다.
  guided(props=this.props){return props.items.length>GUIDED;}
  // 지역을 고르면 반경과 영역 조건은 풀고 그 지역에 지도를 맞춘다.
  enter(region){
    keepArea(region,'map');
    this.setState({region,bounds:null,km:0,focus:null,spot:null,shown:PAGE,fit:this.state.fit+1});
  }
  componentDidMount(){this.alive=true;this.showChip();if(this.restoring)this.load();}
  componentDidUpdate(_,old){
    this.props.onView?.(viewOf(this.state));
    if(old&&old.region!==this.state.region)this.showChip();
  }
  // 휴대폰에서는 지역 단추가 옆으로 넘어가므로 고른 단추가 보이게 민다.
  showChip(){
    const on=this.chips?.querySelector('[aria-pressed="true"]');
    if(on)this.chips.scrollLeft=on.offsetLeft-this.chips.offsetLeft-(this.chips.clientWidth-on.offsetWidth)/2;
  }
  componentWillUnmount(){this.alive=false;this.seq++;}
  // 새로 검색하면 전에 고른 영역에 갇히지 않게 풀고 결과가 보이도록 옮긴다.
  search(){
    this.setState({bounds:null,focus:null,spot:null,shown:PAGE});
    return this.load();
  }
  async load(){
    const n=++this.seq,current=()=>this.alive&&n===this.seq,{q,tags,group}=this.state;
    this.setState({busy:true,error:''});
    try{
      const {ids,named}=await api('search',{q,category:group,...(tags.length?{tags,manual:true,scope:'travel'}:{manual:false}),idsOnly:true});
      if(!current())return;
      // 고른 지역에는 없고 다른 지역에만 있으면 전국에서 보여 준다. 이름이 맞는 곳이 있으면 그곳이 어디 있는지로 정한다.
      const {region}=this.state,found=new Set(named?.length?named:ids),here=inArea(region),lift=ids.length&&!this.props.items.some(p=>found.has(p.id)&&here(p));
      this.setState({ids,named:new Set(named),busy:false,fit:this.state.fit+1,...(lift?{region:'전체'}:{})});
    }catch(e){if(current())this.setState({error:e.message,busy:false});}
  }
  // 되살린 화면에서는 처음 알려 주는 위치로 지도를 옮기지 않는다.
  // 지역을 먼저 고르는 지도에서 위치를 켜면 가까운 곳만 보여 준다.
  locate(origin){
    const {region,km}=this.state,guided=this.guided();
    if(!this.alive&&(this.props.view||guided&&region!=='전체'))return this.setState({origin});
    const near=guided&&(origin?{region:'전체',km:km||NEAR_KM}:{km:0});
    this.setState({origin,focus:origin,spot:null,bounds:null,...near});
  }
  changeGroup(group){
    this.seq++;
    this.setState({group,ids:null,busy:false,error:'',shown:PAGE},()=>{if(this.state.q.trim()||this.state.tags.length)this.load();});
  }
  reset(){this.seq++;keepArea(null,'map');this.setState({...blank,ids:null,focus:null,spot:null,busy:false,error:'',fit:this.state.fit+1});}
  async lookup(p){
    this.setState({busy:true,error:''});
    try{
      const {matches}=await api('location/address',{address:p.address});
      if(this.alive)this.setState({choice:{p,matches},error:matches.length?'':'일치하는 주소가 없습니다.'});
    }catch(e){if(this.alive)this.setState({error:e.message});}
    finally{if(this.alive)this.setState({busy:false});}
  }
  // 글자 하나를 칠 때마다 전체 장소를 다시 훑지 않게 조건이 바뀔 때만 계산한다.
  rows(){
    const s=this.state;
    return this.sorted(this.props.items,s.ids,s.named,s.group,s.region,s.bounds,s.km,s.origin,s.sort,s.found);
  }
  sorted=memoLast((items,ids,named,group,region,bounds,km,origin,sort,found)=>{
    // 지역부터 고르는 지도는 여행 탐색과 같은 장소를 센다. 스토어는 이름으로 찾거나 분류에서 고르면 나온다.
    const travel=group==='전체'&&!ids&&this.guided(),s={ids,named,group,bounds,km,origin,sort,found},here=inArea(region),byId=new Map(items.map(p=>[p.id,p]));
    const all=(s.ids?s.ids.map(id=>byId.get(id)):items)
      .filter(p=>here(p)&&inCategory(p,s.group)&&(!travel||travelParents.includes(parentOf(p.group||p.category))))
      .map(p=>s.found[p.id]?.addressSource===p.address?{...p,...s.found[p.id]}:p);
    const near=p=>!s.km||!s.origin||(d=>d!=null&&d<=s.km*1000)(distance(s.origin,p));
    const rows=all.filter(p=>(!s.bounds||inside(p,s.bounds))&&near(p));
    if(s.origin&&s.sort==='distance'){
      const far=new Map(rows.map(p=>[p,distance(s.origin,p)??Infinity]));
      rows.sort((a,b)=>far.get(a)-far.get(b));
    }
    return {all,rows:photoFirst(rows,{named:s.ids?s.named:null})};
  });
  narrowed(){const s=this.state;return !!(s.ids||s.bounds||s.km&&s.origin||s.group!=='전체');}
  // 이름표는 언어가 바뀌면 다시 만든다.
  layer=memoLast((rows,guided,region,narrowed,_lang)=>{
    const located=rows.filter(point);
    return {located,areas:layerFor({guided,region,narrowed,located})};
  });
  // 반경은 내 위치에서 재므로 고른 지역과 함께 쓰지 않는다.
  changeKm(km){this.setState({km,shown:PAGE,...(km&&this.guided()?{region:'전체'}:{})});}
  province(){return provinceFor(this.state.region.split(' ')[0],this.props.items);}
  regionRow(){
    // 반경으로 볼 때는 전국도 시도도 고른 것이 아니다.
    const province=this.state.km?null:this.province();
    return h('div',{className:'rg-chips',ref:el=>{this.chips=el;},role:'group','aria-label':t('지역')},...[...regionsIn(this.props.items),'전체'].map(name=>
      btn(regionName(name),()=>this.enter(name),'pill'+(name===province?' active':''),{key:name,'aria-pressed':name===province})));
  }
  districtPick(){
    const province=this.province(),districts=districtsIn(this.props.items).filter(x=>x.district&&x.province===province);
    return districts.length>1&&h('label',{key:'district',className:'rg-district'},h('span',null,t('시·군·구')),
      h('select',{value:this.state.region,onChange:e=>this.enter(e.target.value)},h('option',{value:province},t('시·군·구 전체')),
        ...districts.map(x=>h('option',{key:x.value,value:x.value},districtName(x.value)))));
  }
  results(rows,located,missing,areas){
    const s=this.state,{select}=this.props;
    return [this.guided()&&this.districtPick(),h('h2',{key:'title'},`검색 결과 ${rows.length}곳`),
      h('small',{key:'count'},areas?t(s.region==='전체'?'지역을 누르면 지도에 표시해요.':'시·군을 누르면 지도에 표시해요.'):`지도 표시 ${located.length}곳 · 위치 미확인 ${missing}곳`),
      s.bounds&&btn('영역 검색 해제',()=>this.setState({bounds:null}),'textlink',{key:'area'}),
      ...rows.slice(0,s.shown).map(p=>h(MiniPlace,{key:p.id,p,d:distance(s.origin,p),open:()=>select(p),action:this.action(p)})),
      rows.length>s.shown&&btn(t('더 보기'),()=>this.setState({shown:s.shown+PAGE}),'btn',{key:'more'}),
      !rows.length&&h('p',{key:'none'},'조건에 맞는 장소가 없습니다.')];
  }
  filters(){
    const s=this.state,parent=parentOf(s.group);
    return h('form',{className:'map45-filters',onSubmit:e=>{e.preventDefault();this.search();}},
      h('input',{placeholder:'지역, 장소 이름 또는 관심사',value:s.q,onChange:e=>this.setState({q:e.target.value})}),
      h('select',{'aria-label':t('분류'),value:parent,onChange:e=>this.changeGroup(e.target.value)},
        ...['전체',...Object.keys(categoryIcon)].map(g=>h('option',{key:g},g))),
      exploreTree[parent]&&h('select',{'aria-label':t('세부 분류'),value:s.group,onChange:e=>this.changeGroup(e.target.value)},
        h('option',{value:parent},t('종류 전체')),...exploreTree[parent].map(g=>h('option',{key:g,value:g},t(g)))),
      h('select',{value:s.km,onChange:e=>this.changeKm(Number(e.target.value)),disabled:!s.origin},
        ...[0,1,3,5,10,30,50].map(k=>h('option',{key:k,value:k},k?k+'km':'반경 전체'))),
      h('select',{'aria-label':t('검색 결과 정렬'),value:s.origin?s.sort:'normal',disabled:!s.origin,onChange:e=>this.setState({sort:e.target.value,shown:PAGE})},
        h('option',{value:'distance'},t('가까운 순')),h('option',{value:'normal'},t('추천순'))),
      h('button',{className:'btn primary',type:'submit',disabled:s.busy},'검색'),
      btn('필터 초기화',()=>this.reset()),this.props.again&&this.guided()&&h(Restart,{again:this.props.again}));
  }
  choice(){
    const {choice,found}=this.state;
    if(!choice)return null;
    const pick=c=>this.setState({choice:null,focus:c,
      found:{...found,[choice.p.id]:{lat:c.lat,lng:c.lng,addressSource:choice.p.address}}});
    return h('div',{className:'row wrap'},h('strong',null,choice.p.name+' 주소 확인'),
      ...choice.matches.map((c,i)=>btn(c.address,()=>pick(c),'btn',{key:i})),btn('닫기',()=>this.setState({choice:null})));
  }
  action(p){
    if(point(p))return btn('지도',()=>this.setState({focus:point(p),spot:p},()=>this.props.select(p)),'btn');
    return p.address&&btn('위치 확인',()=>this.lookup(p),'btn',{disabled:this.state.busy});
  }
  render(){
    const s=this.state,{mapKey,select,items}=this.props,{all,rows}=this.rows(),guided=this.guided();
    const {located,areas}=this.layer(rows,guided,s.region,this.narrowed(),language()),missing=all.filter(p=>!point(p)).length;
    // 아직 아무 조건도 없으면 목록 대신 지역을 고르는 단추를 보여 준다. 전국을 고른 사람에게는 다시 묻지 않는다.
    const asking=guided&&s.region==='전체'&&areaNow('map')!=='전체'&&!this.narrowed();
    return h('section',{className:'map45-explore'+(guided?' rg-guided':'')},h('h1',null,'지도 탐색'),
      h(LocationControl,{onChange:origin=>this.locate(origin)}),
      this.filters(),guided&&this.regionRow(),s.error&&h('p',{role:'status'},s.error),this.choice(),
      h('div',{className:'map45-layout'},
        h('section',{className:'map45-results'},...(asking?[
          h('h2',{key:'ask'},t('지역을 선택해 주세요')),h('small',{key:'how'},t('지도나 이름을 눌러 주세요.')),
          h(RegionButtons,{key:'regions',regions:regionsIn(items),choose:region=>this.enter(region)})]
          :this.results(rows,located,missing,areas))),
        h('section',null,
          h(KakaoMap,{mapKey,points:areas?(s.spot?this.only(s.spot):none):located,areas,onArrive:region=>this.enter(region),
            origin:s.origin,center:s.focus,focus:s.focus,fit:s.fit,cluster:true,
            onSelect:select,onHover:select,onArea:bounds=>this.setState({bounds,shown:PAGE}),height:'var(--map-h,540px)'}),
          h('small',null,t(areas?'지역 이름을 눌러 들어가 보세요.':'위치를 선택해 상세 정보를 보세요.')))));
  }
  only=memoLast(p=>[p]);
}
