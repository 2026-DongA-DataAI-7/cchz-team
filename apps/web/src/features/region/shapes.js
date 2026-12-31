import {isWide} from "../../shared/regions.js";
import {AREAS} from "../scratch/areas.js";
import {OUTLINES,WHOLE} from "./outlines.js";
import {CITY_PARTS} from "./cityParts.js";
// 지역의 모양. 조각마다 축척이 다르므로 scale을 곱하면 outlines.js와 같은 좌표가 된다. at은 이름 자리, box는 [왼쪽, 위, 오른쪽, 아래]다.
// 이름이 같은 두 고성군은 시도로 가른다.
const SAME={"강원 고성군":"고성군51","경남 고성군":"고성군48"};
const byKey=new Map(AREAS.map(a=>[a.key,a]));
// 나들이 지도의 시·군. 광역시의 구처럼 거기에 없으면 undefined다.
export const areaOf=value=>byKey.get(SAME[value]||value.split(" ")[1]);
const placed=({d,c,b},scale)=>({d,scale,at:c.map((v,i)=>v*scale[i]),box:b.map((v,i)=>v*scale[i%2])});
const cityPart=part=>placed(part,[.1,.1]);
export const isCity=province=>!isWide(province);
// 시·군·구 하나의 모양. 광역시의 구는 서울과 부산만 그림이 있고, 없으면 undefined다.
export function shapeOf(value){
  const [province,name]=value.split(" ");
  if(isCity(province)){const part=CITY_PARTS[province]?.find(x=>x.key===name);return part&&cityPart(part);}
  const area=areaOf(value);
  return area&&placed(area,[1.62443,1.43429]);
}
export function boxOf(d){
  const n=d.match(/-?[\d.]+/g).map(Number),x=n.filter((_,i)=>i%2===0),y=n.filter((_,i)=>i%2);
  return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
}
const drawn=d=>({d,scale:[1,1],box:boxOf(d)});
export const outlineOf=province=>drawn(OUTLINES[province].d);
// 붙어 있는 광역시와 세종까지 합친 도의 땅.
export const groupLand=home=>drawn(WHOLE[home]||OUTLINES[home].d);
export const joined=names=>drawn(names.map(name=>OUTLINES[name].d).join(""));
// 한 시도의 땅 전체. 도는 고를 수 있는 시·군을, 서울과 부산은 모든 구를 합치고, 조각이 없으면 바깥선을 쓴다.
export function wholeOf(province,districts){
  const list=province in CITY_PARTS?CITY_PARTS[province].map(cityPart):districts.map(shapeOf).filter(Boolean);
  if(!list.length)return outlineOf(province);
  const box=list.reduce((b,x)=>[Math.min(b[0],x.box[0]),Math.min(b[1],x.box[1]),Math.max(b[2],x.box[2]),Math.max(b[3],x.box[3])],[Infinity,Infinity,-Infinity,-Infinity]);
  return {d:list.map(x=>x.d).join(""),scale:list[0].scale,box};
}
