import {point} from "../shared/geo.js";
import {resolveLegs} from "./routeLegs.js";
// 같은 경로를 잠깐만 다시 쓴다. 이 화면의 메모리에만 두고 5분이 지나거나 로그아웃하면 버린다.
// 실패한 구간도 그대로 둔다. 다시 묻는 것은 사용자가 "다시 시도"를 눌렀을 때뿐이다.
export function routeCache({ttl=5*60000,max=30,now=()=>Date.now()}={}){
  const rows=new Map();
  // 지울 때마다 올린다. 지우기 전에 시작한 조회는 결과를 남기지 못한다.
  let generation=0;
  const keyOf=(points,mode)=>JSON.stringify([mode,points.map(point)]);
  const alive=(points,mode)=>{
    const row=rows.get(keyOf(points,mode));
    return row&&row.until>now()?row:null;
  };
  const get=(points,mode)=>alive(points,mode)?.route||null;
  const set=(points,mode,route,until)=>{
    const key=keyOf(points,mode);
    rows.delete(key);
    if(!route)return;
    rows.set(key,{route,until});
    if(rows.size>max)rows.delete(rows.keys().next().value);
  };
  return {get,clear(){generation++;rows.clear();},
    // retry는 성공한 구간을 두고 실패한 구간만 다시 묻는다. shown은 화면에 있는 경로다. 캐시가 만료돼도 다시 쓴다.
    async load(points,mode,request,isCurrent=()=>true,{retry=false,shown=null}={}){
      const row=alive(points,mode),known=row?.route||(retry?shown:null),started=generation;
      if(known&&!retry)return known;
      const route=await resolveLegs(points,mode,request,isCurrent,known?.legs);
      // 다시 쓴 구간의 수명은 늘리지 않는다. 이미 만료된 구간이 섞이면 화면에만 쓴다.
      const until=row?.until??(known?0:now()+ttl);
      if(started===generation&&isCurrent()&&until>now())set(points,mode,route,until);
      return route;
    }};
}
export const routes=routeCache();
