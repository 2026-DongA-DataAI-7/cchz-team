import {canRecommend} from './placePolicy.js';
// WGS84 only. No approximate coordinates for missing data.
export function point(p) {
  const num=v=>typeof v==='number'||(typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim()))?Number(v):NaN;
  const lat=num(p?.lat),lng=num(p?.lng);
  return Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&(lat!==0||lng!==0)?{lat,lng}:null;
}
export function distance(a,b){
  a=point(a);b=point(b);if(!a||!b)return null;
  const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlng=(b.lng-a.lng)*rad;
  const h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlng/2)**2;
  return 6371008.8*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
export function inside(p,b){p=point(p);return !!(p&&b&&p.lat>=b.south&&p.lat<=b.north&&(b.west<=b.east?p.lng>=b.west&&p.lng<=b.east:p.lng>=b.west||p.lng<=b.east));}
export const eligible=p=>canRecommend(p);
export function nearby(items,origin,km=10){return items.filter(eligible).map(p=>({p,d:distance(origin,p)})).filter(x=>x.d!==null&&x.d<=km*1000).sort((a,b)=>a.d-b.d||String(a.p.id).localeCompare(String(b.p.id)));}
export const distanceText=d=>d==null?'거리 미확인':d<1000?`${Math.round(d)}m`:`${(d/1000).toFixed(1)}km`;
export const modes={car:'자동차',walk:'도보',publictraffic:'대중교통',bicycle:'자전거'};
export function routeSignature(points,mode){return JSON.stringify([mode,points.map(p=>[p?.id,point(p)])]);}

// The API and the provisional timeline use the same straight-line estimate.
export function estimatedLeg(a,b,mode){
  const meters=distance(a,b);
  if(meters==null)return null;
  const speed={walk:4,bicycle:14,car:35,publictraffic:25}[mode]||35;
  const estimatedMinutes=Math.ceil(meters*.06/speed);
  return {fallback:true,straightLineMeters:Math.round(meters),estimatedMinutes,
    meters:Math.round(meters),seconds:estimatedMinutes*60,lines:[[point(a),point(b)]]};
}
