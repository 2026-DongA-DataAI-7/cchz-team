import { fail, user } from '../identity/index.js';
import { perMinute } from '../recommend/guard.js';
import { routeBudget, addressBudget } from './budget.js';
import { point, modes, estimatedLeg } from '../../../../web/src/shared/geo.js';
const endpoints={car:'https://apis-navi.kakaomobility.com/v1/directions'};
const configured=()=>Boolean(process.env.KAKAO_REST_KEY?.trim());
export const locationStatus=()=>({restConfigured:configured()});
async function get(url,params,budget,fetcher=fetch,signal=AbortSignal.timeout(4000)){
  const key=process.env.KAKAO_REST_KEY?.trim();if(!key)fail('주소 검색을 이용할 수 없어요.',503);
  const u=new URL(url);for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));
  if(!budget.take())fail('요청이 많아요. 잠시 후 다시 시도해 주세요.',429);
  let r;try{r=await fetcher(u,{headers:{Authorization:'KakaoAK '+key},signal,redirect:'error'});}catch{fail('카카오 API 연결 실패 또는 시간 초과',502);}
  if(!r.ok)fail(r.status===429?'카카오 API 이용 한도 초과':r.status===401||r.status===403?'주소 검색을 이용할 수 없어요.':'카카오 API 요청 실패',r.status===429?429:502);
  try{return await r.json();}catch{fail('카카오 API 응답 형식 오류',502);}
}
export async function geocode(address,fetcher=fetch){
  if(typeof address!=='string'||!address.trim()||address.length>300)fail('주소를 1~300자로 입력하세요.');
  const r=await get('https://dapi.kakao.com/v2/local/search/address.json',{query:address.trim(),analyze_type:'exact',size:5},addressBudget,fetcher);
  if(!Array.isArray(r?.documents))fail('카카오 주소 응답 형식 오류',502);
  return {matches:r.documents.filter(x=>x&&typeof x==='object').map(x=>({...point({lat:x.y,lng:x.x}),address:x.road_address?.address_name||x.address_name})).filter(x=>point(x)&&x.address)};
}
function paths(groups){return groups.map(g=>g.map(a=>point({lat:a?.[1],lng:a?.[0]})).filter(Boolean)).filter(g=>g.length>=2);}
export function parseRoute(r,mode){
  if(!r||typeof r!=='object')fail('카카오 경로 응답 형식 오류',502);
  let meters,seconds,lines;
  if(mode==='car'){
    const x=r.routes?.find(x=>x.result_code===0);meters=x?.summary?.distance;seconds=x?.summary?.duration;
    lines=paths((x?.sections||[]).flatMap(s=>(s.roads||[]).map(road=>{const v=road.vertexes||[];return Array.from({length:Math.floor(v.length/2)},(_,i)=>[v[i*2],v[i*2+1]]);}))); 
  }else{
    const x=mode==='publictraffic'?(r.status==='OK'?r.routes?.[0]:null):r.route;
    meters=x?.properties?.totalDistance;seconds=x?.properties?.totalTime;
    const steps=mode==='publictraffic'?(x?.steps||[]):(x?.legs||[]).flatMap(l=>l.steps||[]);
    lines=paths(steps.map(s=>s.path?.points||[]));
  }
  if(!Number.isFinite(meters)||meters<0||!Number.isFinite(seconds)||seconds<0)fail('조회 가능한 이동 경로가 없습니다.',422);
  return {meters,seconds,lines};
}
const xy=p=>p.lng+','+p.lat;
const tooMany=e=>e?.status===429;
// Kakao answers for a whole request. One stop without a road fails every leg of it.
// noRoute tells the screen, and the legs are asked one by one only when the visitor tries again.
async function carBatch(ps,fetcher,signal){
  const r=await get(endpoints.car,{origin:xy(ps[0]),destination:xy(ps.at(-1)),...(ps.length>2?{waypoints:ps.slice(1,-1).map(xy).join('|')}:{})},routeBudget,fetcher,signal);
  const route=r?.routes?.find(x=>x.result_code===0);
  const whole=ps.length===2||route?.sections?.length===ps.length-1;
  if(r?.routes?.length&&!(route&&whole))return ps.slice(1).map(()=>({noRoute:true}));
  if(ps.length===2)return [parseRoute(r,'car')];
  if(whole)
    return route.sections.map(section=>parseRoute({routes:[{result_code:0,summary:section,sections:[section]}]},'car'));
  fail('조회 가능한 이동 경로가 없습니다.',422);
}
async function carLegs(points,fetcher,signal){
  const legs=[];
  // Up to five waypoints per request. Adjacent batches share one endpoint.
  for(let i=0;i<points.length-1;i+=6){
    const ps=points.slice(i,i+7);
    try{legs.push(...await carBatch(ps,fetcher,signal));}
    catch(e){legs.push(...ps.slice(1).map(()=>({limited:tooMany(e)})));}
  }
  return legs;
}
// Every leg has its own time limit, so one slow answer does not cost the others.
async function eachLeg(points,fetcher){
  const rows=await Promise.all(points.slice(1).map((p,i)=>carLegs([points[i],p],fetcher,AbortSignal.timeout(4000))));
  return rows.flat();
}
// Transit, walking and cycling work only where their server is set.
const available=mode=>mode==='car'?configured():
  Boolean(process.env[{publictraffic:'ODSAY_KEY',walk:'OSRM_WALK_URL',bicycle:'OSRM_BICYCLE_URL'}[mode]]);
async function provider(points,mode,fetcher,split) {
  const signal=AbortSignal.timeout(4000);
  if(mode==='car')return split?eachLeg(points,fetcher):carLegs(points,fetcher,signal);
  async function read(url){
    const r=await fetcher(url,{signal,redirect:'error'});
    if(!r.ok)throw Error();
    return r.json();
  }
  if(mode==='publictraffic'){
    const results=await Promise.allSettled(points.slice(1).map(async(b,i)=>{
      const a=points[i],u=new URL('https://api.odsay.com/v1/api/searchPubTransPathT');
      u.search=new URLSearchParams({SX:a.lng,SY:a.lat,EX:b.lng,EY:b.lat,apiKey:process.env.ODSAY_KEY});
      const path=(await read(u)).result.path[0];
      const stops=(path.subPath||[]).flatMap(s=>s.passStopList?.stations||[]).map(s=>point({lng:s.x,lat:s.y})).filter(Boolean);
      return {meters:path.info.totalDistance,seconds:path.info.totalTime*60,lines:[[a,...stops,b]],schematic:true};
    }));
    return results.map(r=>r.status==="fulfilled"?r.value:null);
  }
  // Require a routing server built with the matching profile.
  const base=process.env[mode==='walk'?'OSRM_WALK_URL':'OSRM_BICYCLE_URL'];
  const url=new URL('/route/v1/'+(mode==='walk'?'foot':'bike')+'/'+points.map(xy).join(';'),base);
  url.search='steps=true&geometries=geojson&overview=false';
  const result=await read(url);
  return result.routes[0].legs.map(l=>({meters:l.distance,seconds:l.duration,lines:paths(l.steps.map(s=>s.geometry.coordinates))}));
}
export async function directions({points,mode,split=false}={},fetcher=fetch){
  if(typeof mode!=='string'||!Object.hasOwn(modes,mode)||!Array.isArray(points)||points.length<2||points.length>12||points.some(p=>!point(p)))fail('이동수단과 좌표를 확인해 주세요.');
  const coords=points.map(point),estimated=coords.slice(1).map((p,i)=>estimatedLeg(coords[i],p,mode));
  const straightLineMeters=estimated.reduce((n,x)=>n+x.meters,0);
  const served=available(mode);
  let legs,limited=false;
  try{
    legs=!straightLineMeters||!served?estimated:await provider(coords,mode,fetcher,split===true);
    limited=legs.some(leg=>leg?.limited);
    if(legs.length!==estimated.length)throw Error();
    legs=legs.map((leg,i)=>{
      if(!leg?.lines?.length||![leg.meters,leg.seconds].every(v=>Number.isFinite(v)&&v>=0)
        ||(leg.seconds===0&&estimated[i].seconds>0))return leg?.noRoute?{...estimated[i],noRoute:true}:estimated[i];
      return {...leg,fallback:!!leg.fallback};
    });
  }catch{legs=estimated;}
  const seconds=legs.reduce((n,x)=>n+x.seconds,0);
  // unavailable: 이 이동수단은 조회할 곳이 없다. limited: 한도 때문에 조회하지 못한 구간이 있다.
  return {mode,legs,...(served?{}:{unavailable:true}),...(limited?{limited}:{}),fallback:legs.some(l=>l.fallback),schematic:legs.some(l=>l.schematic),straightLineMeters,estimatedMinutes:Math.ceil(seconds/60),meters:legs.reduce((n,x)=>n+x.meters,0),seconds,lines:legs.flatMap(x=>x.lines)};
}
// Members have their own allowance. Guests behind one address share a larger one.
const memberCalls=perMinute(30),guestCalls=perMinute(Number(process.env.LOCATION_GUEST_LIMIT)||60);
// The same route asked again while the first answer is on its way uses that answer. Nothing is kept afterwards.
const running=new Map();
function shared({points,mode,split}){
  const key=JSON.stringify([mode,split===true,Array.isArray(points)?points.map(point):null]);
  if(!running.has(key))running.set(key,directions({points,mode,split}).finally(()=>running.delete(key)));
  return running.get(key);
}
export async function locationRoute(req,p,body){
  if(req.method!=='POST'||!['location/address','location/route'].includes(p))return undefined;
  const member=user(req);
  if(member)memberCalls(p+member.id);else guestCalls(p+req.socket.remoteAddress);
  const b=await body(req);if(!b||typeof b!=='object'||Array.isArray(b))fail('잘못된 위치 요청');
  return p==='location/address'?geocode(b.address):shared(b);
}
