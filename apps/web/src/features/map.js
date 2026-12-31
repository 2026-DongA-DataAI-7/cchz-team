import {deleteButton} from "../shared/deleteButton.js";
import {t} from "../shared/locale.js";
import { h,C,btn,api } from '../shared/ui.js';
import { point,modes,distanceText } from '../shared/geo.js';
import { SketchCluster } from './sketchCluster.js';
import { spread,lead,nudge,separate } from './mapLabels.js';
import { RegionMap } from './region/map.js';
import { shapeOf } from './region/shapes.js';
import { locationAgreed,onLocationRefused,LocationConsent } from './locationConsent.js';
let loader,loadedKey;
export function sdk(key){
  if(!key)return Promise.reject(Error('지도 키 미설정'));
  if(loader&&loadedKey===key)return loader;
  loadedKey=key;
  loader=new Promise((ok,fail)=>{
    let done=false;const script=document.createElement('script');
    const finish=(err,m)=>{if(done)return;done=true;clearTimeout(timer);abort.abort();if(err){script.remove();loader=null;fail(err);}else ok(m);};
    const timer=setTimeout(()=>finish(Error('지도 로딩 시간 초과')),5000);
    const abort=new AbortController();
    script.onerror=()=>finish(Error('지도 SDK 연결 실패'));
    script.onload=()=>{try{window.kakao.maps.load(()=>finish(null,window.kakao.maps));}catch{finish(Error('지도 SDK 초기화 실패'));}};
    fetch('/maps-sdk.js',{method:'HEAD',cache:'no-store',signal:abort.signal})
      .then(r=>{
        if(done)return;
        const src=new URL(r.headers.get('X-Map-Script'));
        if(!r.ok || src.origin!=='https://dapi.kakao.com' || src.pathname!=='/v2/maps/sdk.js' || !src.searchParams.has('appkey'))throw Error();
        script.src=src.href;
        document.head.appendChild(script);
      }).catch(()=>finish(Error('지도 SDK 연결 실패')));
  });return loader;
}
// 새 배열이어도 내용이 같으면 마커를 다시 만들지 않는다.
const shown=p=>[p?.id,p?.name,p?.order,p?.lat,p?.lng];
const samePoints=(a=[],b=[])=>a===b||a.length===b.length&&a.every((p,i)=>p===b[i]||shown(p).every((v,k)=>v===shown(b[i])[k]));
const sameSpot=(a,b)=>a===b||JSON.stringify(point(a))===JSON.stringify(point(b));
const coords=m=>({lat:m.getLat(),lng:m.getLng()});
// 커서를 올려 정보를 보는 것은 마우스가 있는 기기에서만 한다. 지나가는 핀마다 열리지 않게 잠깐 머물러야 연다.
const HOVER_MS=150;
// 순번은 제 높이의 이만큼 핀 위에 띄운다.
const RISE=1.9;
// 고른 순번을 다른 순번과 핀 위에 올릴 때 쓰는 순서.
const TOP=1000;
// 순번의 평소 순서. 핀이 순번을 덮어 다른 곳이 눌리지 않게 핀보다 위에 둔다.
const BASE=1;
const canHover=()=>typeof matchMedia==='function'&&matchMedia('(hover: hover)').matches;
export class KakaoMap extends C{
  state={failed:false,ready:false}; alive=false; markers=[]; overlays=[]; lines=[]; events=[]; markerEvents=[];
  componentDidMount(){this.alive=true;this.init();}
  componentWillUnmount(){this.alive=false;this.generation=(this.generation||0)+1;this.cleanup();}
  componentDidUpdate(prev){if(prev.mapKey!==this.props.mapKey){this.cleanup();this.init();return;}
    if(!this.map)return;
    const now=this.props,moved=!samePoints(prev.points,now.points)||prev.areas!==now.areas,origin=!sameSpot(prev.origin,now.origin);
    const aimed=prev.focus!==now.focus||prev.center!==now.center||prev.fit!==now.fit;
    if(!moved&&!origin&&!aimed&&prev.lines===now.lines&&prev.estimatedLines===now.estimatedLines)return;
    const spots=()=>JSON.stringify((prev.points||[]).map(point))!==JSON.stringify((now.points||[]).map(point));
    // 보는 곳만 바뀌었으면 핀은 그대로 두고 지도만 옮긴다.
    if(!moved&&!origin&&this.seen&&prev.lines===now.lines&&prev.estimatedLines===now.estimatedLines)return this.aim();
    this.draw(aimed||!now.onArea&&(origin||moved&&spots()));
  }
  // 마커는 그대로 두므로 누른 순간의 장소 정보를 다시 찾는다.
  select(p){this.props.onSelect?.(this.props.points?.find(x=>x.id===p.id)||p);}
  hover(p){clearTimeout(this.hoverTimer);this.hoverTimer=p&&setTimeout(()=>{if(this.alive)this.props.onHover?.(this.props.points?.find(x=>x.id===p.id)||p);},HOVER_MS);}
  // 커서나 초점이 닿은 곳의 순번을 다른 순번 위로 올리고 이름을 보여 준다. 일정 카드에서도 부른다. id가 없으면 되돌린다.
  highlight(id){this.hot=id??null;this.paint();}
  // 눌러서 고른 곳은 다른 곳을 고를 때까지 남긴다. 손가락으로 쓰는 기기에는 커서가 없어 이것으로 표시한다.
  pick(id){this.picked=id??null;this.paint();}
  paint(){
    const id=this.hot??this.picked;
    for(const x of this.numbers||[]){
      const on=id!=null&&x.id===id;
      if(on===!!x.on)continue;
      x.on=on;x.el.className=on?'map45-number on':'map45-number';x.overlay.setZIndex?.(on?TOP:BASE);
      if(on)this.fit(x.name);
    }
  }
  // 이름표가 지도 틀에 잘리지 않게 옆으로 밀고, 위가 모자라면 순번 아래에 둔다.
  fit(name){
    if(!name?.getBoundingClientRect||!this.el?.getBoundingClientRect)return;
    name.className='map45-name';name.style.transform='';
    const {dx,under}=nudge(name.getBoundingClientRect(),this.el.getBoundingClientRect());
    if(under)name.className='map45-name under';
    if(dx)name.style.transform=`translateX(calc(-50% + ${dx}px))`;
  }
  // 가까운 순번끼리 가리지 않게 벌린다. 확대와 축소에 따라 겹치는 정도가 달라지므로 지도가 멈출 때마다 다시 잰다.
  arrange=()=>{
    this.arrangeAreas();
    const labels=this.numbers||[];
    if(!this.map||!labels.length)return;
    const proj=this.map.getProjection?.();
    if(!proj?.containerPointFromCoords)return;
    const w=labels[0].el.offsetWidth||30,h=labels[0].el.offsetHeight||30,rise=(RISE-1)*h;
    // 순번의 원래 자리는 핀 끝에서 rise만큼 위다. 지도 틀 크기를 알면 틀 밖으로 나가지 않게 한다.
    const spots=labels.map(x=>{const p=proj.containerPointFromCoords(x.position);return {x:p.x,y:p.y-rise-h/2};});
    const frame=this.el?.clientWidth?{width:this.el.clientWidth,height:this.el.clientHeight}:null;
    spread(spots,{w,h,frame,drop:rise+h/2})
      .forEach((d,i)=>{
        const {el,line}=labels[i],to=lead(d,rise,h);
        el.style.transform=to?`translate(${d.dx}px,${d.dy}px)`:'';
        // 옮긴 순번은 어느 핀의 것인지 알 수 있게 제 핀까지 선으로 잇는다.
        line.className=to?.up?'map45-lead up':'map45-lead';
        Object.assign(line.style,to?{display:'block',width:to.length+'px',transform:`rotate(${to.angle}deg)`}:{display:'none',width:'',transform:''});
      });
    // 지도를 밀거나 순번이 옮겨지면 켜 둔 이름표의 자리도 다시 맞춘다.
    for(const x of labels)if(x.on)this.fit(x.name);
  };
  // 지역 이름표를 서로 겹치지 않게 놓는다.
  arrangeAreas(){
    const names=this.areaNames||[],proj=this.map?.getProjection?.();
    if(!names.length||!proj?.containerPointFromCoords||!this.el?.clientWidth)return;
    const boxes=names.map(x=>({...(({x:px,y})=>({x:px,y}))(proj.containerPointFromCoords(x.position)),w:x.el.offsetWidth,h:x.el.offsetHeight}));
    separate(boxes,{width:this.el.clientWidth,height:this.el.clientHeight})
      .forEach((d,i)=>{names[i].el.style.transform=d.dx||d.dy?`translate(${d.dx}px,${d.dy}px)`:'';});
  }
  cleanup(){this.observer?.disconnect();this.clear();for(const [target,event,fn] of this.events)this.m?.event.removeListener(target,event,fn);this.events=[];this.map=null;}
  clear(){clearTimeout(this.hoverTimer);this.hot=null;this.numbers=[];this.areaNames=[];for(const [target,event,fn] of this.markerEvents)this.m?.event.removeListener(target,event,fn);this.markerEvents=[];this.cluster?.clear();this.cluster=null;for(const m of [...this.markers,...this.overlays,...this.lines])m.setMap(null);this.markers=[];this.overlays=[];this.lines=[];}
  listen(target,event,fn){this.m.event.addListener(target,event,fn);this.events.push([target,event,fn]);}
  async init(){const generation=this.generation=(this.generation||0)+1;if(!this.props.mapKey){this.setState({ready:false,failed:false});return;}this.setState({failed:false,ready:false});try{
    const m=await sdk(this.props.mapKey);if(!this.alive||generation!==this.generation||!this.el)return;
    this.m=m;const center=point(this.props.center)||point(this.props.origin)||point(this.props.points?.find(point))||{lat:36.3,lng:127.8};
    this.map=new m.Map(this.el,{center:new m.LatLng(center.lat,center.lng),level: this.props.points?.some(point)||point(this.props.center)||point(this.props.origin)?5:13});
    if(m.ZoomControl)this.map.addControl(new m.ZoomControl(),m.ControlPosition.RIGHT);
    this.listen(this.map,'click',e=>this.props.onPick?.(coords(e.latLng)));
    this.listen(this.map,'idle',this.arrange);
    if(typeof ResizeObserver!=='undefined'){this.observer=new ResizeObserver(()=>{this.map?.relayout();this.arrange();});this.observer.observe(this.el);}
    this.draw(true);this.setState({ready:true});
  }catch{if(this.alive&&generation===this.generation)this.setState({failed:true});}}
  draw(fit){const {m,map}=this;if(!map)return;this.clear();const bounds=new m.LatLngBounds(),ps=[],mouse=canHover(),hovering=!!this.props.onHover&&mouse;
    const entries=(this.props.points||[]).map((p,i)=>({p,i,c:point(p)})).filter(x=>x.c);
    for(const {p,i,c} of entries){const position=new m.LatLng(c.lat,c.lng);bounds.extend(position);ps.push(position);
      const marker=new m.Marker({position,title:p.name||'',map:this.props.cluster?null:map});this.markers.push(marker);
      if(this.props.onSelect){const fn=()=>{this.pick(p.id);this.select(p);};m.event.addListener(marker,'click',fn);this.markerEvents.push([marker,'click',fn]);}
      if(hovering)for(const [event,fn] of [['mouseover',()=>this.hover(p)],['mouseout',()=>this.hover(null)]]){m.event.addListener(marker,event,fn);this.markerEvents.push([marker,event,fn]);}
      if(this.props.numbered){const label=document.createElement('button');label.type='button';label.className='map45-number';label.textContent=String(p.order??i+1);label.ariaLabel=[label.textContent,p.name].filter(Boolean).join(' ');label.onclick=()=>{this.pick(p.id);this.select(p);};
        const line=document.createElement('i');line.className='map45-lead';
        const name=document.createElement('span');name.className='map45-name';name.textContent=p.name||'';
        label.append(line,name);
        // 커서나 키보드 초점이 닿은 순번을 맨 앞으로 올린다. 손가락으로 누를 때 따라오는 가짜 커서 이벤트는 받지 않는다.
        label.onpointerenter=e=>{if(e.pointerType==='mouse')this.highlight(p.id);};label.onpointerleave=e=>{if(e.pointerType==='mouse')this.highlight(null);};
        label.onfocus=()=>this.highlight(p.id);label.onblur=()=>this.highlight(null);
        if(mouse)for(const [event,id] of [['mouseover',p.id],['mouseout',null]]){const fn=()=>this.highlight(id);m.event.addListener(marker,event,fn);this.markerEvents.push([marker,event,fn]);}
        const overlay=new m.CustomOverlay({map,position,content:label,yAnchor:RISE,zIndex:BASE});
        this.overlays.push(overlay);this.numbers.push({id:p.id,el:label,line,name,position,overlay});}
    }
    // 장소 대신 지역 이름을 보여 줄 때. 누르면 그 지역으로 들어간다.
    for(const area of this.props.areas||[]){
      const position=new m.LatLng(area.lat,area.lng),el=document.createElement('button');
      bounds.extend(position);ps.push(position);
      el.type='button';el.className='map45-region';el.textContent=area.label;el.onclick=()=>this.props.onArrive?.(area.key);
      this.overlays.push(new m.CustomOverlay({map,position,content:el,yAnchor:.5,zIndex:BASE}));
      this.areaNames.push({el,position});
    }
    if(this.props.cluster&&m.MarkerClusterer){this.cluster=new m.MarkerClusterer({map,averageCenter:true,minLevel:8});this.cluster.addMarkers(this.markers);}else for(const marker of this.markers)marker.setMap(map);
    const origin=point(this.props.origin);if(origin){const position=new m.LatLng(origin.lat,origin.lng);const label=document.createElement('span');label.className='map45-current';label.textContent=t(this.props.originLabel||'내 위치');this.overlays.push(new m.CustomOverlay({map,position,content:label}));if(this.props.fitOrigin){bounds.extend(position);ps.push(position);}}
    const lines=[...(this.props.lines||[]).map(line=>[line,this.props.estimated]),...(this.props.estimatedLines||[]).map(line=>[line,true])];
    for(const [line,estimated] of lines){const path=line.map(point).filter(Boolean).map(c=>new m.LatLng(c.lat,c.lng));if(path.length>=2)this.lines.push(new m.Polyline({map,path,strokeWeight:5,strokeColor:'#2055ad',strokeOpacity:.9,strokeStyle:estimated?'dash':'solid'}));}
    this.seen={bounds,ps};
    if(fit)this.aim();
    this.arrange();this.paint();
  }
  // 정한 가운데가 있으면 그곳으로, 없으면 모든 핀이 보이게 옮긴다. 순번 자리는 지도가 멈추면 arrange가 다시 잡는다.
  aim(){const {m,map}=this,{bounds,ps}=this.seen,center=point(this.props.center);
    if(center){map.setCenter(new m.LatLng(center.lat,center.lng));if(this.props.focus)map.setLevel(5);}else if(ps.length===1){map.setCenter(ps[0]);map.setLevel(5);}else if(ps.length>1)map.setBounds(bounds);
  }
  area=()=>{if(!this.map)return;const b=this.map.getBounds(),sw=coords(b.getSouthWest()),ne=coords(b.getNorthEast());this.props.onArea?.({south:sw.lat,west:sw.lng,north:ne.lat,east:ne.lng});};
  render(){return h('div',{className:'map45-wrap'},h('div',{className:'map45-canvas',ref:e=>this.el=e,style:{height:this.props.height||340},'aria-label':'카카오 지도'}),(!this.props.mapKey||this.state.failed)&&h(this.props.areas?.length?SketchAreas:this.props.cluster&&this.props.points?.some(point)?SketchCluster:Sketch,{...this.props,failed:this.state.failed}),this.props.mapKey&&!this.state.ready&&!this.state.failed&&h('div',{className:'map45-empty'},'지도 불러오는 중…'),this.props.onArea&&!this.props.areas&&this.state.ready&&btn('이 지도 영역에서 다시 검색',this.area,'map45-area btn'),this.props.onPick&&this.state.ready&&h('small',{className:'map45-pick'},'지도를 클릭하여 위치를 지정하세요.'));}
}
// 카카오 지도가 없을 때는 우리 그림 지도에서 지역을 고른다. 시·군 그림이 없는 광역시는 이름 단추만 보여 준다.
function SketchAreas({areas,onArrive,height}){
  const keys=areas.map(a=>a.key),province=keys[0].split(' ')[0],drawn=province===keys[0]?h(RegionMap,{key:'korea',regions:keys,level:0,choose:onArrive})
    :keys.every(shapeOf)&&h(RegionMap,{key:province,districts:keys,value:province,level:1,choose:key=>onArrive(key)});
  return h('div',{className:'rg-sketch',style:{height:height||340}},drawn||
    h('div',{className:'row wrap'},...areas.map(a=>btn(a.label,()=>onArrive(a.key),'map45-region',{key:a.key}))));
}
function Sketch({points=[],origin,lines:known=[],estimatedLines=[],onSelect,height,failed}){
  const lines=[...known,...estimatedLines];
  const valid=points.filter(point),all=[...valid,origin,...lines.flat()].map(point).filter(Boolean);
  if(!all.length)return h('div',{className:'map45-empty'},t(failed?'지도를 불러오지 못했어요. 연결과 등록 도메인을 확인해 주세요.':'지도를 표시할 수 없어요.'));
  const axis=k=>{const lo=all.reduce((n,p)=>Math.min(n,p[k]),Infinity),span=all.reduce((n,p)=>Math.max(n,p[k]),-Infinity)-lo;return p=>span?10+80*(point(p)[k]-lo)/span:50};
  const x=axis('lng'),y=axis('lat');
  return h('div',{className:'sketch46',style:{height:height||340}},
    h('small',null,t('위치 개요 · 실제 지도와 다름')),
    h('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none'},...lines.map((l,i)=>h('polyline',{key:i,fill:'none',stroke:'var(--brand)',strokeWidth:2,strokeDasharray:'5 5',vectorEffect:'non-scaling-stroke',points:l.filter(point).map(p=>x(p)+','+(100-y(p))).join(' ')}))),
    ...[...valid,...(point(origin)?[origin]:[])].map((p,i)=>btn(p===origin?t('출발'):p.order??i+1,()=>p!==origin&&onSelect?.(p),'pin46',{key:i,title:p.name,style:{left:x(p)+'%',top:(100-y(p))+'%'}})));
}
export class PlaceMap extends C{
  state={matches:[],mode:'car'};
  asked=0;
  componentDidMount(){
    // 동의를 거두면 기다리던 길찾기를 버리고, 내 위치로 그린 경로도 지운다.
    this.quiet=onLocationRefused(()=>{this.asked++;this.setState({busy:false,route:null,origin:null});});
  }
  componentWillUnmount(){this.asked++;this.quiet?.();}
  async lookup(){this.setState({busy:true,error:''});try{const {matches}=await api('location/address',{address:this.props.place.address});this.setState({matches,error:matches.length?'':t('위치를 찾지 못했어요.')});}catch{this.setState({error:t('주소 검색을 이용할 수 없어요.')});}finally{this.setState({busy:false});}}
  async route(c){
    if(!locationAgreed())return this.setState({ask:c});
    // 위치나 경로를 기다리는 사이 동의를 거두거나 화면을 닫았으면 좌표를 보내지도 그리지도 않는다.
    const n=++this.asked,going=()=>n===this.asked&&locationAgreed();
    this.setState({busy:true,error:'',route:null});
    try{
      const pos=await new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{timeout:6000}));
      if(!going())return;
      const origin={lat:pos.coords.latitude,lng:pos.coords.longitude};
      const route=await api('location/route',{points:[origin,c],mode:this.state.mode});
      if(going())this.setState({route,origin});
    }catch{if(going())this.setState({error:t('출발 위치를 확인해 주세요.')});}finally{if(n===this.asked)this.setState({busy:false});}
  }
  render(){
    const {place:p,mapKey}=this.props,s=this.state,c=point(p)||s.chosen,r=s.route;
    return h('div',{className:'place45'},
      s.ask&&h(LocationConsent,{agree:()=>{this.setState({ask:null});this.route(s.ask);},close:()=>this.setState({ask:null})}),
      h(KakaoMap,{mapKey,points:c?[{...p,...c}]:[],origin:s.origin,fitOrigin:true,lines:r?.lines,estimated:r?.fallback||r?.schematic,height:280}),
      !c&&p.address&&btn(t('주소로 위치 확인'),()=>this.lookup(),'btn',{disabled:s.busy}),
      ...s.matches.map((x,i)=>btn(x.address,()=>this.setState({chosen:x,matches:[]}),'btn',{key:i})),
      c&&h('div',{className:'row wrap'},h('select',{value:s.mode,disabled:s.busy,'aria-label':t('이동수단'),onChange:e=>this.setState({mode:e.target.value,route:null,origin:null})},...Object.entries(modes).map(([k,v])=>h('option',{key:k,value:k},t(v)))),btn(t('내 위치에서 길찾기'),()=>this.route(c),'btn',{disabled:s.busy})),
      r&&h('p',null,t(r.fallback?'직선 추정':r.schematic?'정류장 기준':'경로'), ' · ',distanceText(r.meters),' · ',r.estimatedMinutes,t('분')),s.error&&h('p',{role:'status'},s.error));
  }
}
export class LocationEditor extends C{
  state={mapKey:null,matches:[],message:'',busy:false};
  sequence=0;
  componentDidMount(){
    this.alive=true;
    api('status').then(r=>this.alive&&this.setState({mapKey:r.mapKey||''}))
      .catch(()=>this.alive&&this.setState({mapKey:''}));
  }
  componentWillUnmount(){this.alive=false;this.sequence++;}
  componentDidUpdate(prev){
    if(['address','lat','lng'].some(k=>prev[k]!==this.props[k]))this.resetLookup();
  }
  resetLookup(){
    this.sequence++;
    this.setState({matches:[],message:'',busy:false});
  }
  pick(p){
    const c=point(p);
    if(!c)return;
    this.resetLookup();
    this.props.onChange(c);
  }
  async lookup(){
    const address=this.props.address,id=++this.sequence;
    this.setState({busy:true,message:'',matches:[]});
    try{
      const r=await api('location/address',{address});
      if(id!==this.sequence)return;
      const matches=r.matches.filter(point);
      this.setState({matches,message:matches.length?'결과를 선택하세요.':'일치하는 주소가 없습니다.'});
    }catch{if(id===this.sequence)this.setState({message:'주소 검색을 이용할 수 없어요.'});}
    finally{if(id===this.sequence)this.setState({busy:false});}
  }
  render(){
    const {address,onChange,lat,lng}=this.props,c=point(this.props),s=this.state;
    return h('div',{className:'location45-editor'},
      h('div',{className:'row wrap'},
        btn('주소로 좌표 검색',()=>this.lookup(),'btn',{disabled:!address||s.busy}),
        h('small',{role:'status'},c?t('위도')+' '+c.lat+' · '+t('경도')+' '+c.lng:t('위치 미지정')),
        (lat!=null&&lat!==''||lng!=null&&lng!=='')&&deleteButton('좌표를 삭제할까요?',()=>onChange({lat:'',lng:''}),{label:'좌표 삭제'})),
      s.message&&h('small',{role:'status'},t(s.message)),
      ...s.matches.map((p,i)=>btn(p.address,()=>this.pick(p),'btn',{key:i})),
      s.mapKey?h(KakaoMap,{mapKey:s.mapKey,points:c?[{...c,name:t('등록 위치')}]:[],onPick:p=>this.pick(p),height:260}):
        s.mapKey===''&&h('small',null,t('지도를 표시할 수 없어요. 주소로 검색하거나 좌표를 직접 입력해 주세요.')));
  }
}
