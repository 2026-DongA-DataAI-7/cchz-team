// Limits and input checks for one feed request. The feed itself stays free of HTTP concerns.
import {fail} from "../identity/index.js";
import {point} from "../../../../web/src/shared/geo.js";
const MINUTE=60000, KEYS=5000;
const busy=()=>fail("요청이 많아요. 잠시 후 다시 시도해 주세요.",429);
export function perMinute(limit,now=Date.now){
  const used=new Map();
  return key=>{
    const at=now();
    let row=used.get(key);
    if(!row||row.until<=at){
      // Reinsert so that the oldest window is the first one dropped.
      used.delete(key);
      used.set(key,row={n:0,until:at+MINUTE});
      if(used.size>KEYS)used.delete(used.keys().next().value);
    }
    if(++row.n>limit)busy();
  };
}
// A finished job hands its slot to the next one, so the running count never exceeds the limit.
export function gate({running=2,waiting=20}={}){
  const queue=[],owners=new Map();
  let active=0;
  return async(owner,work,most=4)=>{
    const mine=owners.get(owner)||0;
    if(mine>=most || (active>=running&&queue.length>=waiting))busy();
    owners.set(owner,mine+1);
    try{
      if(active<running)active++;
      else await new Promise(ok=>queue.push(ok));
      try{return await work();}
      finally{
        const next=queue.shift();
        if(next)next();else active--;
      }
    }finally{
      const left=owners.get(owner)-1;
      if(left)owners.set(owner,left);else owners.delete(owner);
    }
  };
}
const text=(max)=>v=>typeof v==="string"&&v.length<=max;
const list=check=>v=>Array.isArray(v)&&v.every(check);
const table=check=>v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.entries(v).every(([k,x])=>k.length<=100&&check(x));
const flag=v=>typeof v==="boolean";
const id=text(100);
const rules={
  tags:list(id),recent:list(id),favs:list(id),planned:list(id),hidden:list(id),searches:list(id),
  tagIds:list(v=>id(v)||Number.isFinite(v)),
  seenAt:table(text(40)),searchAt:table(text(40)),
  impressions:table(v=>Number.isFinite(v)&&v>=0),
  region:id,category:id,visit:id,q:text(1000),
  // An empty date or time means that none was chosen.
  date:v=>v===""||(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
    !Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v),
  time:v=>v===""||(typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)),
  party:v=>(typeof v==="number"||(typeof v==="string"&&/^\d+$/.test(v)))&&Number.isInteger(Number(v))&&Number(v)>=1&&Number(v)<=1000,
  // 내 주변 추천의 기준점과 반경(km). 저장하거나 기록하지 않는다.
  near:v=>v!==null&&typeof v==="object"&&typeof v.lat==="number"&&typeof v.lng==="number"&&!!point(v)&&Number.isFinite(v.km)&&v.km>=.1&&v.km<=50,
  enabled:flag,summary:flag,requireAvailable:flag,
};
// Types and single values are checked here. List length is bounded by the body size,
// because an older client may legitimately hold a long list.
export function validateFeed(input){
  for(const [key,valid] of Object.entries(rules))
    if(Object.hasOwn(input,key) && !valid(input[key]))fail("추천 요청 형식을 확인해 주세요.");
  return input;
}
