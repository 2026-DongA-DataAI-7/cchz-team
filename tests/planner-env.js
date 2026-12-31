// 일정 화면 테스트가 함께 쓰는 가짜 브라우저. 저장소, 잠금, 확인 창, 서버 응답을 흉내 낸다.
import "./fixture-env.js";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
export const storage=new Map(),P="nadeuri-v1:";
Object.assign(globalThis,{React:ctx.React,sessionStorage:{getItem:()=>null},window:{addEventListener(){},removeEventListener(){}},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
// 창마다 순서를 지키는 잠금. 브라우저의 navigator.locks와 같은 약속이다.
export const held=new Map(),names=[];
const request=(name,work)=>{
  names.push(name);
  const next=(held.get(name)||Promise.resolve()).then(work);
  held.set(name,next.catch(()=>{}));
  return next;
};
Object.defineProperty(globalThis,"navigator",{configurable:true,value:{}});
export const withLocks=on=>{globalThis.navigator.locks=on?{request}:undefined;};
// 확인 창의 답과 물은 내용. closed는 영업을 마친 곳을 묻는 요청의 답이다.
// 5분 뒤 다시 확인하는 예약이 테스트를 붙잡지 않게 한다.
const later=setTimeout;
globalThis.setTimeout=(work,ms,...rest)=>{const id=later(work,ms,...rest);if(ms>=5000)id.unref();return id;};
export const ui={answer:true,asked:[],closed:[]};
const element=tag=>({tag,dataset:{},children:[],textContent:"",setAttribute(){},prepend(){},remove(){},close(){},focus(){},
  append(x){this.children.push(x);},showModal(){
    const form=this.children[0];
    ui.asked.push(form.children.map(x=>x.textContent).join("|"));
    if(typeof ui.answer==="function")return ui.answer(form,this);
    ui.answer?form.onsubmit({preventDefault(){}}):this.oncancel({preventDefault(){}});
  }});
globalThis.document={createElement:element,body:element("body"),addEventListener(){},removeEventListener(){}};
export const {Planner,addPlace,keepUnknown}=await import("../apps/web/src/features/planner.js");
export const {SavedPlans}=await import("../apps/web/src/features/savedPlans.js");
export const {MapExplore}=await import("../apps/web/src/features/mapExplore.js");
export const {KakaoMap}=await import("../apps/web/src/features/map.js");
export const {routeCache,routes}=await import("../apps/web/src/features/routeCache.js");
export const {resolveLegs}=await import("../apps/web/src/features/routeLegs.js");
export const policy=await import("../apps/web/src/shared/placePolicy.js");
export const store=await import("../apps/web/src/shared/planStore.js");
export const {forgetAccount}=await import("../apps/web/src/shared/consent.js");
export const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
export const words=n=>Array.isArray(n)?n.map(words).join(""):n?.props?words(n.props.children):n===false||n==null?"":String(n);
export const place=(id,lat=36,more={})=>({id,name:"이름"+id,group:"관광지",category:"관광지",region:"경주",regionKeys:["경주"],tags:[],lat,lng:127,...more});
export const user={id:"u"},KEY=P+"journey-u";
export const saved=()=>JSON.parse(storage.get(KEY)||"null");
export const aside=()=>JSON.parse(storage.get(KEY+"-saved")||"[]");
export const live=c=>{
  c.setState=(v,cb)=>{const old=c.state;c.state={...c.state,...(typeof v==="function"?v(c.state):v)};c.componentDidUpdate?.(c.props,old);cb?.();};
  return c;
};
export const items=[place("a"),place("b",36.01),place("c",36.02)];
export const calls=[];
globalThis.fetch=async(url,o)=>{
  calls.push([url,o?.body&&JSON.parse(o.body)]);
  if(url.endsWith("places/closed"))return Response.json({places:ui.closed});
  if(url.endsWith("location/route")){const {points,mode}=JSON.parse(o.body);return Response.json({mode,legs:points.slice(1).map(()=>({seconds:60,meters:100}))});}
  return Response.json([]);
};
export const open=(props={})=>{const p=live(new Planner({items,favs:[],prefs:{enabled:false,tags:[]},user,...props}));p.alive=true;return p;};
export const settle=async()=>{for(let i=0;i<20;i++)await new Promise(ok=>setImmediate(ok));};
export const put=(plan,extra={})=>storage.set(KEY,JSON.stringify({region:"전체",start:"2030-01-07",party:2,length:"반나절",days:[["a"]],...plan,...extra}));
export function reset(){
  storage.clear();routes.clear();calls.length=0;withLocks(true);
  Object.assign(ui,{answer:true,asked:[],closed:[]});
}
