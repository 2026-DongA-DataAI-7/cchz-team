import {latest} from "../shared/latest.js";
import {deleteButton} from "../shared/deleteButton.js";
import {routes} from "./routeCache.js";
import {Transport} from "./transport.js";
import {bindReorder} from "./reorder.js";
import {timeline} from "./timeline.js";
import {course,courseWithRoutes} from "./course.js";
import {addDays as plus,todayInKorea as today,tomorrowInKorea as tomorrow} from "../shared/koreanDate.js";
import {courseConfig} from "./courseConfig.js";
import {mealFit} from "./courseDay.js";
import {minutes} from "./openInfo.js";
import {TimeField} from "./timePick.js";
import {validDeparture} from "./draftTimes.js";
import {spots} from "./spots.js";
import {startTime,startRow,wayBack,backRow} from "./startRow.js";
import {SUB_ICON,classify,parentOf} from "../shared/categories.js";
import {t,language} from "../shared/locale.js";
import { provinceOf, areaOptions, areaFor, awayArea, inArea, AROUND } from "../shared/regions.js";
import { regionName } from "./region/pick.js";
import { AreaField } from "./areaPick.js";
import { BigStops, lockPage, keepInside, escapeBig } from "./planMapBig.js";
import { BigPlace } from "./planMapPlace.js";
import { ask } from "../shared/dialog.js";
import {
  h,
  C,
  api,
  btn,
  row,
  categoryIcon,
  icon,
} from "../shared/ui.js";
import { planKey as key, replacePlan } from "../shared/planStore.js";
import { isOperating, isClosedDown, canRecommend, pictured, photoFirst } from "../shared/placePolicy.js";
import { PlanSync } from "./planSync.js";
import { SavedPlans, stopInfo } from "./savedPlans.js";
import { rating } from "./reviews.js";
import { durations, counts, daySettings, normalizePlan, placeByTime, sleepAt, storedPlan, titleOf, MAX_NIGHTS } from "./planModel.js";
import { point, distance, distanceText, modes, routeSignature } from "../shared/geo.js";
import { KakaoMap } from "./map.js";
import { LocationControl, currentLocation, watchLocation, MiniPlace } from "./nearby.js";
import { picture } from "./booking/summary.js";
const routeSummary = r => [
  t(r.fallback?"추정 포함":r.schematic?"정류장 기준":"경로")," ",distanceText(r.meters)," · ",
  r.legs.reduce((m,leg)=>m+Math.ceil(leg.seconds/60),0),t("분")
];
const PAGE = 60;
const blank = (region) => ({
  region,
  start: tomorrow(),
  length: "반나절",
  party: 2,
  days: [[]],
  nights: 2, stopSettings: [], mode: "car",
});
import { space, available, mean } from "../shared/vectors.js";
// 초안은 한 줄로 온다. 숙소에서 하루가 끝나고, 숙소로 나눌 수 없으면 고르게 나눈다.
export function splitDraft(ids, count, items) {
  const stay=new Set(items.filter(p=>p.group===courseConfig.groups.stay).map(p=>p.id));
  const days=Array.from({length:count},()=>[]);
  if(count>1 && ids.filter(id=>stay.has(id)).length===count-1){
    let i=0;
    for(const id of ids){days[i].push(id);if(stay.has(id))i++;}
  }else [...new Set(ids)].forEach((id,i,all)=>days[Math.floor(i*count/all.length)].push(id));
  return days;
}
// 볼 수 없는 장소는 추천이 다루지 못한다. 담아 둔 날의 원래 순서에 되돌려 놓는다.
export function keepUnknown(result, keep, known) {
  keep.forEach((day,i)=>day.forEach(({id,setting},at)=>{
    if(known.has(id)||result.days[i].includes(id))return;
    result.days[i].splice(Math.min(at,result.days[i].length),0,id);
    if(setting)result.settings[i]={...result.settings[i],[id]:setting};
  }));
  return result;
}
export async function acceptDraft(plan, booking, user, items) {
  const ids = plan.stops.map((x) => x.id),
    region = plan.region || items.find((x) => x.id === ids[0])?.region;
  if (!region) return false;
  const next = {...blank(areaFor(region, items) || region),
    ...normalizePlan({length:plan.length||plan.duration, nights:plan.nights, days:[]}),
    start: booking?.date >= today() ? booking.date : tomorrow(),
    // 초안에서 고른 출발 시간을 일정에도 쓴다.
    ...(validDeparture(plan.departure) && { departure: plan.departure }),
    party: Math.max(1, Math.min(20, booking?.quantity || 1))};
  // 도우미가 날짜별로 짜 왔으면 그대로 쓴다.
  const days = plan.days?.length === next.days.length ? plan.days.map(day => day.slice()) : splitDraft(ids, next.days.length, items);
  // 초안은 사용자가 담은 일정이 아니다. 예약한 곳은 예약한 날에만 둔다.
  const once = booking?.time && booking.placeId && booking.date === next.start;
  if(once)days.forEach((day,i)=>{if(i)days[i]=day.filter(id=>id!==booking.placeId);});
  // 날짜별로 짜 온 일정은 순서와 식사·숙소 자리까지 그대로 담는다. 예약 시각이 있을 때만 그 시각에 맞춰 다시 놓는다.
  const ready = plan.days?.length === days.length && plan.settings?.length === days.length && !(booking?.time && booking.placeId);
  const result = ready ? {days, settings:plan.settings, notices:plan.notices} : course({items, pool:[], days:days.length, start:next.start, departure:next.departure,
    halfDay:next.length === "반나절", mode:next.mode,
    records:booking?.time && booking.placeId ? [{...booking, status:"confirmed"}] : [],
    keep:days.map(day=>day.map(id=>({id})))});
  // 식당이나 숙소를 넣지 못한 이유도 함께 담는다.
  const draft = storedPlan({...next, days:result.days, notices:result.notices,
    // 도우미가 고른 곳이다. 추천 코스를 다시 만들면 바뀔 수 있다.
    stopSettings:result.settings.map(day=>Object.fromEntries(Object.entries(day).map(([id,x])=>[id,{...x,auto:true}])))});
  return replacePlan(key(user), async old =>
    old?.days?.flat().length && !(await ask("현재 일정을 추천 코스로 바꿀까요?")) ? null : draft);
}
export async function addPlace(p, user) {
  let added=false;
  const saved=await replacePlan(key(user),old=>{
    const data=normalizePlan(old||blank(provinceOf(p)||p.region));
    if(data.region!==p.region&&data.region!==provinceOf(p)&&!p.regionKeys?.includes(data.region))data.region="전체";
    added=!data.days.flat().includes(p.id);
    if(added)data.days[data.day||0].push(p.id);
    return data;
  });
  if(saved&&added)api("activity",{action:"plan_add",id:p.id}).catch(()=>{});
  return saved;
}
// 사진 아래에 어떤 곳인지 보여 준다. 시각 아래의 순번은 지도 번호와 같다.
function kindBadge(p){
  const group=parentOf(p.group||p.category),kind=classify(p)||group;
  return h("span",{className:"kindBadge"},icon(SUB_ICON[kind]||categoryIcon[group]||"map-pin",26),
    h("span",null,kind));
}
export class Planner extends C {
  constructor(p) {
    super(p);
    this.k = key(p.user);
    const {scroll,...view}=p.view||{};
    this.sync = new PlanSync(this.k, {show:plan=>this.show(plan),
      notify:message=>{if(this.alive)this.setState({message});}});
    this.state = {
      ...normalizePlan(this.sync.loaded || blank("전체")),
      closed: [],
      mapOpen: true, big: false, bigPick: null, origin: currentLocation(), route: null, routeError:"", routeBusy:false,
      filter: "전체",
      query: "",
      message: "",
      ...view,
    };
    // 장소 상세를 보고 돌아왔을 때 장소 추가 목록을 보던 자리로 되돌린다.
    this.wantY=scroll>0?scroll:null;
  }
  // 돌아왔을 때 되살릴 장소 추가의 조건과 목록 위치.
  view(){const {filter,query,shown}=this.state;return {filter,query,shown,scroll:this.listY||0};}
  keep(){this.props.onView?.(this.view());}
  bindList=node=>{this.list=node;this.settle();};
  bindMap=map=>{this.plot=map;};
  // 지도 크게 보기. 같은 지도를 화면 가득 키우고, 닫으면 누른 단추로 초점을 돌려준다.
  bindBig=el=>{this.bigBox=el;};
  setBig=big=>this.setState({big,bigPick:null},()=>{lockPage(big);this.bigBox?.querySelector(big?".bigClose":".bigOpen")?.focus();});
  // 크게 본 동안 Esc는 장소 요약을 먼저 닫고 그다음 큰 창을 닫는다. Tab은 큰 창과 요약 사이를 돈다.
  bigKey=e=>{
    if(!this.state.big)return;
    const step=escapeBig(e);
    if(step==="mini"){e.preventDefault();this.props.closeMini?.();return this.bigBox?.querySelector(".bigBack,.bigClose")?.focus();}
    if(step==="big"){e.preventDefault();return this.setBig(false);}
    keepInside(e,[this.bigBox,document.querySelector(".mini46")]);
  };
  // 크게 본 지도에서 고른 곳은 옆 칸에 사진과 리뷰를 보여 주고, 할 일을 고르는 요약도 함께 연다.
  pickBig=p=>{if(!p)return;this.plot?.pick(p.id);this.setState({bigPick:p.id});this.props.select?.(p);};
  bindLocation=el=>{this.locator=el;};
  point(id){this.plot?.highlight(id);}
  // 목록이 채워진 뒤에 한 번만 옮긴다. 그 뒤에는 사용자가 움직인 자리를 따른다.
  settle(){
    const el=this.list;
    if(this.wantY==null||!el||el.scrollHeight<=el.clientHeight)return;
    el.scrollTop=this.wantY;this.listY=el.scrollTop;this.wantY=null;
  }
  // 다른 화면으로 떠나기 직전에 지금 모습을 방문 기록에 남긴다.
  leave=()=>{this.keep();this.props.leave?.();};
  openPlace=id=>{this.leave();location.assign("/place/"+encodeURIComponent(id));};
  find(patch){this.wantY=null;this.listY=0;if(this.list)this.list.scrollTop=0;this.setState(patch);}
  bindTimeline = node => {
    this.unbind?.();
    this.unbind = node && bindReorder(node,(from,to)=>this.modify(day=>{
      day.splice(to,0,...day.splice(from,1));
    }));
  };
  componentDidMount() {
    this.alive=true;document.addEventListener("keydown",this.bigKey);this.setState({days:this.orderDays(this.state)},()=>this.syncRoute());
    this.sync.start();
    this.locate();
    // 지도를 접어 위치 버튼이 없을 때도 위치가 지워진 것을 알아야 한다. 지워진 위치로 경로를 묻지 않는다.
    this.unwatch=watchLocation(this.located);
    document.addEventListener("visibilitychange",this.recheck);
    this.loadClosed();
    const top = areaFor(this.state.region, this.props.items);
    if (top && top !== this.state.region) this.change({ region: top }, "");
    if (this.props.user || sessionStorage.getItem("nadeuri-guest"))
      api("transactions")
        .then((records) => {if(this.alive)this.setState({ records });})
        .catch(() => {});
  }
  located=origin=>{if(this.alive)this.setState({origin,useOrigin:origin?this.state.useOrigin:false});};
  componentWillUnmount(){if(this.state.big)lockPage(false);document.removeEventListener("keydown",this.bigKey);this.unwatch?.();this.sync.stop();document.removeEventListener("visibilitychange",this.recheck);clearTimeout(this.closedTimer);clearTimeout(this.messageTimer);this.alive=false;this.routeSeq=(this.routeSeq||0)+1;}
  change(patch, message = "") {
    const next=normalizePlan({...this.state,...patch});
    next.days=this.orderDays(next);
    const data=storedPlan(next);
    if(next.name)data.name=next.name;
    this.setState({...patch,...data,message:""});
    return this.sync.save(data,message);
  }
  show(plan){
    if(!this.alive)return;
    const next=normalizePlan(plan||blank("전체"));
    // 다른 창이 어느 날짜를 보는지는 따라가지 않는다.
    next.day=Math.min(this.state.day,next.days.length-1);
    next.days=this.orderDays(next);
    this.around=undefined;
    this.setState({name:undefined,...next});
  }
  closedAsks=latest();
  // 목록에 없는 장소 가운데 영업을 마친 곳만 확인한다. 비공개나 삭제된 곳은 서버가 알려 주지 않는다.
  // 장소나 목록이 바뀌었을 때, 화면으로 돌아왔을 때, 5분이 지났을 때 다시 확인한다.
  async loadClosed(force=false){
    const {items}=this.props,known=new Set(items.map(p=>p.id));
    const ids=[...new Set(this.state.days.flat())].filter(id=>!known.has(id)),asked=ids.join("\n");
    if(!force&&asked===this.asked?.ids&&items===this.asked.items)return;
    this.asked={ids:asked,items};
    const current=this.closedAsks();
    clearTimeout(this.closedTimer);
    if(!ids.length)return this.state.closed.length&&this.setState({closed:[]});
    let places=[],timer;
    // 답이 없거나 실패하면 옛 이름과 주소를 계속 보여 주지 않는다.
    const late=new Promise((_,no)=>{timer=setTimeout(no,5000);});
    try{({places}=await Promise.race([api("places/closed",{ids}),late]));}
    catch{if(current())this.asked=null;}
    finally{clearTimeout(timer);}
    if(!this.alive||!current())return;
    this.setState({closed:places});
    if(places.length)this.closedTimer=setTimeout(this.recheck,5*60000);
  }
  recheck=()=>{if(this.alive&&!document.hidden&&(this.state.closed.length||!this.asked))this.loadClosed(true);};
  // 화면에 보여 줄 장소. 이름을 알 수 없는 곳은 undefined다.
  places(){return new Map([...this.state.closed,...this.props.items].map(p=>[p.id,spots.place(p)]));}
  // 이날 들르는 곳과 전날 숙소 가운데 좌표가 없는 곳을 주소로 찾는다.
  async locate(){
    const s=this.state,by=this.places();
    const found=await spots.find([...(s.days[s.day-1]||[]),...s.days[s.day]].map(id=>by.get(id)));
    if(found&&this.alive)this.setState({});
  }
  // 전날 묵은 숙소. 좌표가 없으면 출발지로 쓰지 않는다.
  lastStay(by=this.places()){
    const stay=by.get(this.sleepId(this.state.day-1,by));
    return point(stay)?stay:null;
  }
  // 그날 묵는 곳. 마지막 날에는 묵지 않는다.
  sleepId(day,by=this.places()){
    const s=this.state;
    if(day<0||day>=s.days.length-1)return null;
    return sleepAt(s.days[day],daySettings(s,day),id=>by.get(id)?.group===courseConfig.groups.stay);
  }
  // "여기서 묵어요". 체크한 곳을 그날의 맨 뒤로 보내고 다른 곳의 체크는 푼다.
  setSleep(id,on){
    const s=this.state,settings=Object.fromEntries(Object.entries(daySettings(s,s.day)).map(([k,{sleep,...x}])=>[k,on&&sleep?x:sleep===undefined?x:{...x,sleep}]));
    settings[id]={...settings[id],sleep:on};
    this.change({
      days:s.days.map((d,i)=>i===s.day&&on?[...d.filter(x=>x!==id),id]:d),
      stopSettings:s.days.map((_,i)=>i===s.day?settings:daySettings(s,i)),
    });
  }
  // 출발지는 방문 장소가 아니다. 순번, 체류시간, 저장에 넣지 않는다.
  startPoint(by){
    const s=this.state,stay=this.lastStay(by),mine=s.origin&&(stay?s.away?.[s.day]:s.useOrigin);
    if(mine)return {...s.origin,name:"출발 위치",id:"origin"};
    return stay&&{...stay,id:"origin"};
  }
  // 확정 예약만 시각 순서로 맞춘다. 어떤 장소도 일정에서 빼지 않는다.
  orderDays(s){
    return s.days.map((day,i)=>{
      const locked=new Map((s.records||[]).filter(r=>r.status==="confirmed"&&r.date===plus(s.start,i)).map(r=>[r.placeId,r.time]));
      const sorted=day.filter(id=>locked.has(id)).sort((a,b)=>locked.get(a).localeCompare(locked.get(b)));
      return day.map(id=>locked.has(id)?sorted.shift():id);
    });
  }
  componentDidUpdate(prev,old){
    this.settle();this.keep();
    if(old.message!==this.state.message){
      clearTimeout(this.messageTimer);
      if(this.state.message && this.state.message!== "저장 공간을 확인해 주세요.")
        this.messageTimer=setTimeout(()=>this.setState({message:""}),3000);
    }
    this.syncRoute();
    if(prev.items!==this.props.items||old.days!==this.state.days||old.day!==this.state.day)this.locate();
    if(prev.items!==this.props.items||old.days!==this.state.days)this.loadClosed();
    if(prev.items!==this.props.items||old.records!==this.state.records){
      const days=this.orderDays(this.state);
      if(JSON.stringify(days)!==JSON.stringify(this.state.days))this.setState({days});
    }
  }
  routePoints(){const s=this.state,by=this.places(),settings=daySettings(s,s.day);
    const from=this.startPoint(by);
    return [...(from?[from]:[]),...s.days[s.day].map((id,i)=>({...by.get(id),id,order:i+1,
      ...(settings[id]?.skipRoute&&isClosedDown(by.get(id))?{lat:null,lng:null}:{})}))];}
  syncRoute(){
    const sig=routeSignature(this.routePoints(),this.state.mode);
    if(!this.alive || sig===this.requestedRoute)return;
    // 추천할 때나 조금 전에 조회한 경로는 다시 요청하지 않는다.
    const known=routes.get(this.routePoints(),this.state.mode);
    if(!known)return this.fetchRoute();
    this.requestedRoute=sig;
    this.routeSeq=(this.routeSeq||0)+1;
    this.setState({route:{...known,sig},routeBusy:false,routeError:""});
  }
  // retry는 실패한 구간만 다시 묻는다. 자동으로는 다시 묻지 않는다.
  async fetchRoute(retry=false,shown=null){
    const points=this.routePoints(),mode=this.state.mode;
    const sig=this.requestedRoute=routeSignature(points,mode);
    const n=this.routeSeq=(this.routeSeq||0)+1;
    const current=()=>this.alive&&n===this.routeSeq&&sig===routeSignature(this.routePoints(),this.state.mode);
    if(!points.some((p,i)=>i>0&&point(p)&&point(points[i-1]))){
      this.setState({routeBusy:false,route:null,routeError:points.length>1?t("좌표 미확인"):""});
      return;
    }
    this.setState({routeBusy:true,routeError:"",route:null});
    const route=await routes.load(points,mode,body=>api("location/route",body),current,{retry,shown});
    if(current())this.setState({route:route&&{...route,sig},routeBusy:false});
  }
  updateStop(id,patch){
    const s=this.state,settings=daySettings(s,s.day);
    settings[id]={...settings[id],...patch};
    this.change({stopSettings:s.days.map((_,i)=>i===s.day?settings:daySettings(s,i))});
  }
  // 정한 시각에 맞는 자리로 옮긴다. 확정 예약과 직접 정한 다른 시각은 그대로 둔다.
  setTime(id,time){
    if(!time)return this.updateStop(id,{time});
    const s=this.state,ids=s.days[s.day],day=placeByTime(ids,this.times(),id,minutes(time));
    this.change({
      days:s.days.map((d,i)=>i===s.day?day:d),
      stopSettings:s.days.map((_,i)=>{const x=daySettings(s,i);return i===s.day?{...x,[id]:{...x[id],time}}:x;}),
    },day.every((x,i)=>x===ids[i])?"":t("시각에 맞춰 순서를 옮겼어요."));
  }
  // 이날 장소마다 계산한 시각.
  times(){
    const s=this.state,points=this.routePoints();
    return timeline(points,{...s,date:plus(s.start,s.day),route:s.route?.sig===routeSignature(points,s.mode)?s.route:null,
      stopSettings:daySettings(s,s.day),overnight:s.day<s.days.length-1,sleep:this.sleepId(s.day),halfDay:s.length==="반나절"});
  }
  skipRoute(id,skipRoute) {
    const s=this.state;
    this.change({stopSettings:s.days.map((_,i)=>i===s.day?{...daySettings(s,i),[id]:{...daySettings(s,i)[id],skipRoute}}:daySettings(s,i))});
  }
  // 지역 목록은 장소 목록이 바뀔 때만 다시 센다.
  areas(items){
    if(this.areaItems!==items){const list=items.filter(x=>canRecommend(x));this.areaItems=items;this.areaRows=areaOptions(list);this.areaTotal=list.length;}
    return this.areaRows;
  }
  area(){const s=this.state;return inArea(s.region,{origin:s.origin,km:s.around,distance});}
  // 반경도 일정과 함께 저장한다. 반경을 고른 직후의 지역 변경이 옛 반경으로 덮지 않게 고른 값을 들고 있는다.
  changeAround(around) {
    this.around=around;
    this.change({around},"");
  }
  changeRegion(region) {
    this.change({region,query:"",filter:"전체",...(this.around!=null&&{around:this.around})},"");
    // 내 주변은 위치가 있어야 한다. 없으면 지도를 펴고 위치 설정 창을 바로 연다.
    if(region===AROUND&&!this.state.origin)this.setState({mapOpen:true},()=>this.locator?.start());
  }
  moveDay(i,to) {
    const s=this.state,id=s.days[s.day][i];
    if(to===s.day||s.days[to].includes(id))return;
    const all=s.days.map((_,j)=>({...daySettings(s,j)}));
    if(all[s.day][id])all[to][id]=all[s.day][id];
    delete all[s.day][id];
    this.change({stopSettings:all,days:s.days.map((d,j)=>j===s.day?d.filter((_,k)=>k!==i):j===to?[...d,id]:d)});
  }
  async duration(length,nights=this.state.nights) {
    const overflow=this.state.days.slice(counts(length,nights).length).flat();
    if(overflow.length&&!(await ask("줄어드는 일차의 장소를 마지막 일차에 옮길까요? 기존 장소는 삭제되지 않습니다.")))return;
    this.change({length,nights,day:0});
  }
  modify(fn) {
    const days = this.state.days.map((d) => [...d]);
    fn(days[this.state.day], days);
    this.change({ days });
  }
  async suggest() {
    const s=this.state,{region}=s,{items,favs,prefs}=this.props,hidden=new Set(this.props.hidden);
    if(s.suggesting)return;
    const plan=()=>JSON.stringify([this.state.days,this.state.stopSettings,this.state.start,this.state.departure,this.state.length,this.state.nights,this.state.mode,this.state.region]);
    // 일정 말고 추천에 쓴 조건. 계산하는 동안 바뀌면 옛 조건의 결과를 쓰지 않는다. 취향과 찜은 맞춤 추천을 켰을 때만 쓴다.
    const terms=()=>{
      const {prefs:p,favs:f,hidden:h}=this.props,{region,around,useOrigin,origin,records}=this.state;
      // 내 주변은 위치와 반경이 후보를 정한다.
      return JSON.stringify([!!p.enabled,p.enabled?[p.tags,f]:0,h||[],region===AROUND?[origin,around]:0,useOrigin?[origin]:0,records||[]]);
    };
    const before=plan(),agreed=terms(),same=()=>before===plan()&&agreed===terms();
    const { vectors, query } = space(items.filter(available)),
      taste = mean([
        [query(prefs.enabled ? prefs.tags : []), 1],
        ...(prefs.enabled?favs:[]).map((id) => [vectors.get(id), 1]),
      ]);
    // 관심 없음은 새로 고르는 후보에서만 뺀다. 직접 담은 곳은 keep으로 남는다.
    // 사진 없는 곳은 그 지역의 같은 분류에 사진 있는 곳이 하나도 없을 때만 고른다.
    if(region===AROUND&&!s.origin)return this.setState({message:t("지도에서 위치를 먼저 정해 주세요.")});
    const within=this.area();
    const pool=pictured(items.filter(x=>canRecommend(x,hidden)&&within(x)),{by:x=>x.group,keep:x=>x.group===courseConfig.groups.stay||x.group===courseConfig.groups.meal||(prefs.enabled&&favs.includes(x.id))});
    if(!pool.length)return this.setState({message:t("지역을 넓혀 후보를 추가해 주세요.")});
    // 고른 지역에 맞는 식당이 없을 때 쓸, 지역 밖의 식당. 가까운 곳만 고른다.
    const around=items.filter(x=>x.group===courseConfig.groups.meal&&canRecommend(x,hidden)&&!within(x));
    if(s.days.flat().length && !(await ask("직접 담은 장소는 두고 추천 코스를 새로 만들까요?")))return;
    // 추천이 고른 곳만 바꾼다. 시각을 직접 정한 곳은 사용자의 장소로 본다.
    const keep=s.days.map((day,i)=>{
      const settings=daySettings(s,i);
      return day.filter(id=>!settings[id]?.auto||settings[id].time).map(id=>({id,setting:settings[id]}));
    });
    this.setState({suggesting:true,message:""});
    try{
      const result=await courseWithRoutes({items:[...this.places().values()],pool,around,vectors,taste,keep,days:s.days.length,start:s.start,departure:s.departure,
        halfDay:s.length==="반나절",mode:s.mode,records:s.records||[],origin:s.useOrigin?s.origin:null,tidy:true,favs:prefs.enabled?favs:[]},
        body=>api("location/route",body),()=>this.alive!==false&&same(),routes.load);
      if(this.alive===false)return;
      if(agreed!==terms()||!this.stillOpen(result))return this.setState({message:t("추천 조건이 바뀌었어요. 다시 만들어 주세요.")});
      if(before!==plan()||result.days.length<s.days.length)return this.setState({message:t("일정이 바뀌었어요. 다시 만들어 주세요.")});
      keepUnknown(result,keep,this.places());
      if(!result.days.flat().length)return this.change({notices:result.notices},t("지역을 넓혀 후보를 추가해 주세요."));
      this.change({days:result.days,stopSettings:result.settings,notices:result.notices,day:0},
        t(result.notices.flat().length?"후보가 부족해 일부만 담았어요.":"추천 코스를 저장했어요."));
    }finally{if(this.alive!==false)this.setState({suggesting:false});}
  }
  // 새로 고른 곳이 계산하는 동안 비공개나 폐업으로 바뀌었는지 본다. 직접 담은 곳과 예약은 보지 않는다.
  stillOpen({days,settings}) {
    const now=new Map(this.props.items.map(p=>[p.id,p])),hidden=new Set(this.props.hidden);
    return days.every((day,i)=>day.every(id=>!settings[i][id]?.auto||canRecommend(now.get(id),hidden)));
  }
  async restore(x) {
    for(;;){
      const base=this.sync.base;
      if(this.state.days.flat().length&&!(await ask("현재 일정을 불러온 일정으로 교체할까요?")))return;
      // 묻는 동안 다른 창에서 일정이 바뀌었으면 바뀐 일정을 두고 다시 묻는다.
      if(base===this.sync.base)break;
    }
    return this.change({...storedPlan(x),name:x.name,region:areaFor(x.region,this.props.items)||x.region,
      query:"",filter:"전체"},t("일정을 불러왔어요."));
  }
  bookedElsewhere(id) {
    const s=this.state,dates=s.days.map((_,i)=>plus(s.start,i)),today=dates[s.day];
    const mine=(s.records||[]).filter(r=>r.status==="confirmed"&&r.placeId===id&&dates.includes(r.date));
    return mine.length>0&&!mine.some(r=>r.date===today);
  }
  // 영업 상태는 알리기만 한다. 빼거나 바꿀지는 사용자가 정한다.
  stateNotes(p,settings) {
    if(!p||isOperating(p))return [];
    const closed=isClosedDown(p);
    return [h("small",{key:"state",className:"stopWarn"},t(closed?"폐업한 곳이에요. 다른 장소로 바꿔 주세요.":"휴업 중이에요. 방문 전에 확인해 주세요.")),
      closed&&h("label",{key:"route",className:"stopNote"},h("input",{type:"checkbox",checked:!settings.skipRoute,
        onChange:e=>this.skipRoute(p.id,!e.target.checked)})," ",t("경로 계산에 포함"))];
  }
  render() {
    const s = this.state,
      { items, favs } = this.props, by = this.places(),
      ids = s.days.flat(),
      within = this.area(),
      list = items.filter((x) => canRecommend(x)&&within(x)),
      stops = s.days[s.day], points=this.routePoints(), signature=routeSignature(points,s.mode), route=s.route?.sig===signature?s.route:null;
    const times=this.times(),stay=this.lastStay(by),start=points.find(p=>p.id==="origin"),visits=points.filter(p=>p!==start);
    const settings=daySettings(s,s.day),{meals,stayLabel,groups}=courseConfig,sleep=this.sleepId(s.day,by);
    // 예약 시각 때문에 묵는 곳이 마지막이 아니면 그날 끝에 돌아가는 길을 보여 준다.
    const back=wayBack(by.get(sleep),by.get(stops.at(-1)),times.at(-1),s.mode);
    const roles=stops.map((id,i)=>{
      const p=by.get(id),time=times[i],at=minutes(time.time);
      if(time.role)return time.role;
      // 직접 담은 식당은 방문 시각으로 끼니를 안다.
      return p?.group===groups.meal&&Object.keys(meals).find(k=>(k!=="breakfast"||s.day>0)&&mealFit(p,meals[k])&&
        !Object.values(settings).some(x=>x.role===k)&&at>=minutes(meals[k].from)&&at<=minutes(meals[k].to))||null;
    });
    const roleName=role=>role==="stay"?stayLabel:meals[role]?.label;
    const away=x=>{const area=awayArea(s.region,x);return area&&regionName(area);};
    // 비어 있는 식사와 숙소 자리에 이유를 남긴다.
    const missing=(s.notices?.[s.day]||[]).filter(x=>!roles.includes(x.role)&&(x.role!=="day"||!stops.length||roles.every(r=>r==="stay")));
    const slot=x=>{
      const from=minutes(meals[x.role]?.from),i=x.role==="breakfast"||x.role==="day"?0:
        x.role==="stay"?-1:times.findIndex((time,j)=>roles[j]==="stay"||minutes(time.time)>=from);
      return i<0?stops.length:i;
    };
    const reasons=i=>missing.filter(x=>slot(x)===i).map(x=>h("p",{key:x.role,className:"slotNote"},
      roleName(x.role)&&h("strong",null,t(roleName(x.role))),t(x.reason)));
    const freeCard=(n,k)=>h("div",{className:"freeTime",key:k},t("자유시간")+" "+n+t("분"));
    const available = photoFirst(list.filter(
      (x) =>
        (s.filter === "전체" ||
          (s.filter === "찜한 곳"
            ? favs.includes(x.id)
            : x.group === s.filter)) &&
        s.query
          .trim()
          .split(/\s+/)
          .every((q) =>
            [x.name, x.group, x.category, ...x.tags, ...(x.regionKeys || [])]
              .join(" ")
              .includes(q),
          ),
    ));
    // 조건을 바꾸면 처음 묶음부터 다시 보여 준다.
    const listKey=[s.region,s.filter,s.query].join("\n"),shown=s.shown?.key===listKey?s.shown.n:PAGE;
    const near=s.origin||by.get(stops.at(-1));
    const planTitle=s.name || t(s.region)+" "+t(titleOf(s));
    const count=(language()==="ko"?t("총 ") : "")+new Set(ids).size+t("곳");
    const dayLabel = (day,i) => t((i+1)+"일차")+" "+plus(s.start,i).slice(5).replace("-", "/")+" ("+day.length+")";
    // 크게 본 지도 옆의 방문 순서와, 그 가운데 고른 곳. 다른 날로 바꾸면 고른 곳을 닫는다.
    const bigRows=s.big?stops.map((id,i)=>{const x=by.get(id);return x&&{id,order:i+1,time:times[i].time,name:x.name,kind:classify(x)||parentOf(x.group||x.category)};}).filter(Boolean):[];
    const picked=s.big&&stops.includes(s.bigPick)?by.get(s.bigPick):null;
    // 날짜 고르기. 왼쪽 일정과 크게 본 지도 옆에서 같이 쓴다.
    const dayPick=()=>h("div",{className:"planDays46"},
      s.days.length > 3
        ? h("select", {value:s.day, "aria-label":t("날짜 선택"), onChange:e=>this.change({day:Number(e.target.value)},"")},
            ...s.days.map((day,i)=>h("option",{key:i,value:i},dayLabel(day,i))))
        : s.days.map((day,i)=>btn(dayLabel(day,i),()=>this.change({day:i},""),
            s.day===i?"btn primary":"btn",{key:i,"aria-pressed":s.day===i})));
    const field = (label, input) => h("label", null, label, input);
    const select = (value, fn, options) =>
      h(
        "select",
        { value, onChange: (e) => fn(e.target.value) },
        ...options.map((v) => h("option", { key: v, value: v }, v)),
      );
    return h(
      "section",
      { className: "planner planner45" },
      h("h1", null, t("일정 계획")),
      h(
        "p",
        null,
        "지역과 기간을 고른 뒤 추천 코스를 받거나 직접 장소를 담아 보세요.",
      ),
      h(
        "div",
        { className: "duration" },
        ...Object.keys(durations).map((v) =>
          btn(v, () => this.duration(v), s.length === v ? "chosen" : "", {
            key: v,
            "aria-pressed": s.length === v,
          }),
        ),
      ),
      h(
        "div",
        { className: "plan-config" },
        // 시도, 시군구, 내 주변 가운데 고른다. 칸의 자리와 크기는 출발 시간 칸과 같다.
        h("div",{className:"planTime planArea"},t("여행 지역"),h(AreaField,{value:s.region,options:this.areas(items),total:this.areaTotal,
          km:s.around,changeKm:around=>this.changeAround(around),change:v=>this.changeRegion(v)})),
        field(
          "출발일",
          h("input", {
            type: "date",
            min: today(),
            value: s.start,
            onChange: (e) => this.change({ start: e.target.value }),
          }),
        ),
        // 칸 어디를 눌러도 시각을 고른다. label로 싸면 선택 창 안을 눌러도 다시 열리므로 div에 둔다.
        h("div",{className:"planTime"},t("출발 시간"),h(TimeField,{value:s.departure,label:"출발 시간",change:departure=>this.change({departure,
          // 출발 시간 때문에 빠졌던 이유는 더 이상 맞지 않는다.
          notices:(s.notices||[]).map(day=>day.filter(x=>x.role!=="breakfast"&&x.role!=="day"))})})),
        s.length==="연박" && field("숙박 기간",select(s.nights+"박 "+(s.nights+1)+"일",v=>this.duration("연박",parseInt(v)),Array.from({length:MAX_NIGHTS-1},(_,i)=>`${i+2}박 ${i+3}일`))),
        btn(s.suggesting?"코스 만드는 중…":"추천 코스 만들기", () => this.suggest(), "btn primary", {
          disabled: s.suggesting || !s.start || s.start < today(),
        }),
      ),
      h(
        "div",
        { className: "planning planning45"+(s.mapOpen?"":" map-closed") },
        h(
          "section",
          {className:"schedule46"},
          h("div",{className:"planHead46"},
            h("div",{className:"planSummary"},
              h("h2",{translate:"no",title:planTitle},planTitle),
              h("small",null,count," · ",s.departure)),
            h(SavedPlans, {
              storage:this.k, plan:s,
              saved:name=>this.change({name},t("저장 완료")),
              restore:x=>this.restore(x),
            })),
          s.message && h("p",{role:"status"},s.message),
          dayPick(),
          h("div",{className:"timeline46",ref:this.bindTimeline,key:s.day,tabIndex:0,role:"region","aria-label":t("내 여행 일정")},
          !stops.length && !missing.length &&
            h(
              "p",
              { className: "no-stops" },
              "이날 방문할 장소를 담아 주세요.",
            ),
          stay&&stops.length>0&&startRow({
            stay,origin:s.origin,away:!!(s.origin&&s.away?.[s.day]),time:startTime(s.departure,times[0]),
            editing:s.startEdit,set:patch=>this.setState(patch),
            choose:(away,origin=s.origin)=>this.setState({origin,away:{...s.away,[s.day]:away},startEdit:null}),
          }),
          ...stops.map((id, i) => {
            const x = by.get(id), locked=(s.records||[]).find(r=>r.status==="confirmed"&&r.placeId===id&&r.date===plus(s.start,s.day)), info=settings[id]||{},time=times[i],role=roles[i];
            return [...reasons(i),time.wait>0&&freeCard(time.wait,"wait-"+id),h(
              "article",
              { className: "stop stop45", key:id,title:t("드래그하여 순서 변경"),
                // 카드에 커서나 초점이 닿으면 지도에서 이곳의 순번을 맨 앞으로 올리고, 떠나면 되돌린다. 누르면 고른 채로 남긴다.
                onMouseEnter:()=>this.point(id),onMouseLeave:()=>this.point(null),
                onFocus:()=>this.point(id),onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))this.point(null);},onClick:()=>this.plot?.pick(id) },
              h("time",{className:"axis47"},time.time||"—",time.offset>0&&" +"+time.offset,
                role&&h("span",{className:"slotTag"},t(roleName(role))),
                time.conflict&&h("small",null,t(time.overlap?"시간 겹침":"이동시간 부족")),
                h("span",{className:"stopOrder"},i+1)),
              x&&picture(x),
              x&&kindBadge(x),
              h(
                "div",
                null,
                ...(s.records || [])
                  .filter(
                    (r) =>
                      r.status === "confirmed" &&
                      r.placeId === id &&
                      r.date === plus(s.start, s.day),
                  )
                  .map((r) =>
                    h(
                      "a",
                      {
                        key: r.id,
                        href: "/#reservation-" + r.id,
                        onClick: (e) => {
                          e.preventDefault();
                          this.props.show(r.id);
                        },
                        className: "bkSlot",
                      },
                      "예약 확정",
                      " · ",
                      r.time,
                      " · ",
                      r.quantity + "명",
                    ),
                  ),
                x
                  ? h(
                      "a",
                      {
                        href:
                          "/place/" +
                          id +
                          "?date=" +
                          plus(s.start, s.day) +
                          "&party=" +
                          s.party,
                        onClick:this.leave,
                      },
                      x.name,
                    )
                  : "현재 열람할 수 없는 장소",
                // 링크는 이름 글자에만 건다. 평점과 옆의 빈 곳은 카드를 잡아 끄는 자리다.
                x&&rating(x.rating),
                // 분류는 시각 아래 아이콘에 있으므로 여기에 다시 적지 않는다.
                // 고른 지역 밖의 장소는 어디에 있는지 적는다. 옆 지역에서 데려온 식당이 여기에 든다.
                x&&(away(x)||x.hours||stopInfo(x).minutes>0)&&h("small",null,[away(x),x.hours,stopInfo(x).minutes?stopInfo(x).minutes+"분":null].filter(Boolean).join(" · ")),
                ...this.stateNotes(x,info),
                this.bookedElsewhere(id)&&h("small",{className:"stopNote"},t("다른 날에 예약한 곳이에요.")),
                x&&time.warnings.map(v=>h("small",{key:v,className:"stopWarn"},t(v))),
                times[i].from!=null&&h("small",{className:"stop45-leg"},
                  t(i===0&&stay&&!(s.origin&&s.away?.[s.day])?"숙소에서 이동시간":"이동시간")," · ",t(modes[s.mode])," · ",
                  times[i].travel==null?t(times[i].reserved?"이동시간 확인 필요":"좌표 미확인"):
                  [times[i].travel,t("분")," · ",t(times[i].meters==null?"직접 입력":times[i].estimated?"예상":"경로"),
                    times[i].meters!=null&&[" ",distanceText(times[i].meters)]]),
                h("div",{className:"stop45-time"},h("div",{className:"timeField"},role==="stay"?t("체크인"):t("방문"),h(TimeField,{value:times[i].time,disabled:!!locked,label:role==="stay"?"체크인":"방문 시간",change:time=>this.setTime(id,time)})),role!=="stay"&&h("label",null,t("체류"),info.minutes===null&&" · "+t("{n}분으로 계산").replace("{n}",time.duration),h("select",{value:info.minutes===null?"":time.duration,onChange:e=>this.updateStop(id,{minutes:e.target.value?Number(e.target.value):null})},h("option",{value:""},"미정"),...[...new Set([15,30,45,60,90,120,180,240,360,times[i].duration,info.minutes,stopInfo(x||{}).minutes].filter(n=>Number.isFinite(n)&&n>0))].sort((a,b)=>a-b).map(n=>h("option",{key:n,value:n},n+"분"))))),
                s.day<s.days.length-1&&h("label",{className:"row sleepCheck"},h("input",{type:"checkbox",checked:id===sleep,onChange:e=>this.setSleep(id,e.target.checked)}),t("여기서 묵어요")),
                row(
                  ...[-1, 1].map((n) =>
                    btn(
                      n === 1 ? "↓" : "↑",
                      () =>
                        this.modify((d) => {
                          [d[i], d[i + n]] = [d[i + n], d[i]];
                        }),
                      "btn",
                      {
                        key: n,
                        disabled: !stops[i + n],
                        "aria-label": n === 1 ? "아래로" : "위로",
                      },
                    ),
                  ),
                  s.days.length > 1 &&
                    select(
                      s.day + 1 + "일차",
                      (v) => this.moveDay(i, parseInt(v) - 1),
                      s.days.map((_, j) => j + 1 + "일차"),
                    ),
                  deleteButton("일정에서 이 장소를 삭제할까요?",()=>{
                    const all=this.state.days.map((_,j)=>({...daySettings(this.state,j)}));
                    delete all[s.day][id];
                    this.change({days:this.state.days.map((d,j)=>j===s.day?d.filter(v=>v!==id):d),stopSettings:all});
                  },{description:x?.name}),
                ),
              ),
            ),time.rest>0&&freeCard(time.rest,"rest-"+id)];
          }),
          back&&backRow(back,s.mode),
          ...reasons(stops.length),
          // 영업 정보를 모르는 곳이 있으면 카드마다 적지 않고 여기에 한 번만 알린다.
          times.some(x=>x.notes.length)&&h("small",{className:"stopNote planCheck",key:"check"},t("영업시간과 휴무일은 방문 전에 확인해 주세요.")),
          ids.length > 0 &&
            deleteButton("일정을 모두 비울까요?",
              ()=>this.change({days:s.days.map(()=>[]),stopSettings:[],notices:[]}),{label:"전체 비우기"}),
        )),
        h(
          "section",
          {className:"places46"},
          h("div",{className:"planHead46"},h("h2", null, "장소 추가"),
            !s.mapOpen&&btn("지도 펼치기",()=>this.setState({mapOpen:true}))),
          h(
            "div",
            { className: "place-filter" },
            select(s.filter, (v) => this.find({ filter: v }), [
              "전체",
              "찜한 곳",
              ...Object.keys(categoryIcon),
            ]),
            h("input", {
              placeholder: "장소 이름 또는 관심사",
              value: s.query,
              onChange: (e) => this.find({ query: e.target.value }),
            }),
          ),
          !available.length && h("p", null, s.region===AROUND&&!s.origin?t("지도에서 위치를 먼저 정해 주세요."):"지역이나 분류를 바꿔 보세요."),
          h("div",{className:"candidate45-list",tabIndex:0,role:"region","aria-label":t("장소 추가"),ref:this.bindList,onScroll:e=>{if(this.wantY==null){this.listY=e.currentTarget.scrollTop;this.keep();}}},...available.slice(0,shown).map(x=>h(MiniPlace,{key:x.id,p:x,d:distance(near,x),open:this.openPlace,action:btn(ids.includes(x.id)?"담음":"+ 담기",()=>{this.modify(d=>d.push(x.id));api("activity",{id:x.id,action:"plan_add"}).catch(()=>{})},"btn",{disabled:ids.includes(x.id)})})),
            available.length>shown&&btn(t("더 보기"),()=>this.setState({shown:{key:listKey,n:shown+PAGE}}))),
        ),
        s.mapOpen&&h("section",{className:"plan45-map"+(s.big?" big":""),ref:this.bindBig},h("div",{className:"row between"},h("h2",null,"지도"),
            s.big?btn(t("닫기"),()=>this.setBig(false),"btn bigClose"):h("span",{className:"row mapTools"},btn(t("크게 보기"),()=>this.setBig(true),"btn bigOpen"),btn("지도 접기",()=>this.setState({mapOpen:false})))),
          s.big&&!picked&&s.days.length>1&&dayPick(),
          s.big&&!picked&&h(BigStops,{rows:bigRows,point:id=>this.point(id),choose:id=>this.pickBig(by.get(id))}),
          s.big&&picked&&h(BigPlace,{place:picked,order:bigRows.find(x=>x.id===picked.id)?.order,kind:classify(picked)||parentOf(picked.group||picked.category),
            back:()=>this.setState({bigPick:null},()=>this.bigBox?.querySelector(".bigStops button")?.focus()),open:this.openPlace}),
          h(LocationControl,{ref:this.bindLocation,onChange:this.located}),s.origin&&!stay&&h("label",{className:"row"},h("input",{type:"checkbox",checked:!!s.useOrigin,onChange:e=>this.setState({useOrigin:e.target.checked})}),"출발 위치 포함"),
          h(KakaoMap,{ref:this.bindMap,mapKey:this.props.mapKey,points:visits,origin:start||null,originLabel:start&&stay?"출발":"내 위치",fitOrigin:!!start,numbered:true,lines:route?.lines,estimatedLines:route?.estimatedLines,height:"100%",onSelect:s.big?this.pickBig:this.props.select}),
          h(Transport,{value:s.mode,change:mode=>this.change({mode})}),
          h("small",null,`좌표 확인 ${visits.filter(point).length}/${visits.length}곳`),route&&!route.partial&&h("p",null,routeSummary(route)),
          route?.failed&&h("p",{role:"status",className:"routeRetry"},
            t(route.limited?"경로 조회가 많아 일부 구간은 예상 시간이에요. 잠시 후 다시 시도해 주세요.":
              route.together?"함께 조회한 구간의 경로를 찾지 못했어요. 다시 시도하면 구간별로 확인해요.":"경로를 찾지 못한 구간은 예상 시간이에요.")," ",
            btn(t("다시 시도"),()=>this.fetchRoute(true,route),"textlink",{disabled:s.routeBusy})),
          points.length<2&&h("small",null,t("두 곳 이상 선택해 주세요.")),s.routeError&&h("p",{role:"status"},s.routeError),h("small",null,"교통 상황에 따라 달라질 수 있어요."),btn(s.routeBusy?"동선 확인 중…":"동선 확인",()=>this.fetchRoute(true),"btn primary",{disabled:s.routeBusy||points.length<2})),
      ),


    );
  }
}
