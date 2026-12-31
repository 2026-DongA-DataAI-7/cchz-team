import {api} from "../shared/ui.js";
import {point} from "../shared/geo.js";
import {templeAddresses} from "./templeAddresses.js";
// 좌표가 없는 장소를 주소로 찾는다. 이 화면의 계산과 표시에만 쓰고 장소 자료나 저장한 일정에는 넣지 않는다.
const LATER=5*60000;
// 건물 번호까지 있는 주소만 묻는다. "경주"처럼 넓은 주소는 엉뚱한 곳 한가운데가 나온다.
export function exactAddress(address){
  const text=String(address||"").replace(/\([^)]*\)/g," ").replace(/\s+/g," ").trim();
  const road=/^.+?(?:로|길)\s*\d+(?:-\d+)?(?![\d-]|번)/.exec(text);
  if(road)return road[0];
  return /[동리가]\s*(?:산\s*)?\d+(?:-\d+)?$/.test(text)?text:"";
}
export function spotFinder({request=address=>api("location/address",{address}),now=Date.now,extra=templeAddresses}={}){
  // 찾은 좌표는 새로고침할 때까지 쓴다. 못 찾은 주소와 실패는 5분 뒤에 다시 묻는다.
  const rows=new Map(),running=new Set();
  const waiting=address=>!running.has(address)&&!(rows.get(address)?.spot||rows.get(address)?.until>now());
  // 장소 자료의 주소가 먼저다. 주소가 없을 때만 따로 확인해 둔 주소를 쓴다.
  const addressOf=p=>exactAddress(p?.address||extra[p?.id]);
  return {
    place(p){
      const spot=point(p)?null:rows.get(addressOf(p))?.spot;
      return spot?{...p,...spot}:p;
    },
    // 새로 찾은 곳이 있으면 true.
    async find(places){
      const asks=[...new Set(places.filter(p=>p&&!point(p)).map(addressOf))].filter(x=>x&&waiting(x));
      let found=false;
      for(const address of asks)running.add(address);
      // 주소마다 따로 묻는다. 한 곳이 실패해도 나머지는 계속 찾고, 실패한 주소만 나중에 다시 묻는다.
      await Promise.all(asks.map(async address=>{
        let spot=null;
        try{
          const {matches}=await request(address);
          // 답이 여럿이면 어느 곳인지 알 수 없으므로 쓰지 않는다.
          spot=matches?.length===1?point(matches[0]):null;
        }catch{
          spot=null;
        }finally{
          rows.set(address,{spot,until:now()+LATER});
          running.delete(address);
        }
        if(spot)found=true;
      }));
      return found;
    },
  };
}
export const spots=spotFinder();
