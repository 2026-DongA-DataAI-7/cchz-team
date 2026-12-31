import {provinceOf,provinces,districtOf} from '../shared/regions.js';
import {point} from '../shared/geo.js';
import {t} from '../shared/locale.js';
import {OUTLINES} from './region/outlines.js';
import {districtName} from './region/pick.js';
// 지도 탐색에서 핀을 그릴지 지역 이름을 그릴지 정한다. 장소가 많을 때만 이름을 쓴다.
// GUIDED: 전체 장소가 이보다 적으면(찜한 곳, 시연 자료) 지역을 고르지 않아도 핀을 모두 그린다.
// PINS: 시·군을 고르지 않고 검색이나 반경, 영역으로 좁혔을 때 한 번에 그리는 핀의 수.
export const GUIDED=300,PINS=1000;
const middle=list=>list.sort((a,b)=>a-b)[list.length>>1];
// rows에 장소가 있는 시도. 자리는 정해 둔 곳을 쓴다.
export function provinceAreas(rows){
  const found=new Set(rows.map(provinceOf));
  return provinces.filter(name=>found.has(name)).map(key=>({key,label:t(key),lat:OUTLINES[key].lat,lng:OUTLINES[key].lng}));
}
// rows에 장소가 있는 시·군·구. 자리는 그곳 장소들의 가운데다.
export function districtAreas(rows){
  const spots=new Map();
  for(const p of rows){
    const key=districtOf(p),c=key&&point(p);
    if(!c)continue;
    if(!spots.has(key))spots.set(key,[]);
    spots.get(key).push(c);
  }
  return [...spots].map(([key,list])=>({key,label:districtName(key,true),lat:middle(list.map(c=>c.lat)),lng:middle(list.map(c=>c.lng))}));
}
// 지도에 그릴 것. areas가 있으면 이름을, 없으면 핀을 그린다.
export function layerFor({guided,region,narrowed,located}){
  if(!guided||region.includes(' ')||narrowed&&located.length<=PINS)return null;
  const areas=region==='전체'?provinceAreas(located):districtAreas(located);
  return areas.length>1||region==='전체'&&areas.length?areas:null;
}
