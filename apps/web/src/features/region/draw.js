import {h} from "../../shared/ui.js";
import {t} from "../../shared/locale.js";
import {separate} from "../mapLabels.js";
import {REGIONS,districtName,regionName} from "./pick.js";
import {groupFor,groupsOf} from "./groups.js";
import {LANDS} from "./lands.js";
import {groupLand,isCity,joined,outlineOf,shapeOf,wholeOf} from "./shapes.js";
// 지역 지도의 그림. 땅은 미리 그려 둔 그림이고, 그 위에 누르는 자리와 이름표, 고른 곳의 잔디만 그린다.
// 마우스와 손가락으로 고르는 그림이다. 키보드와 화면 낭독기는 같은 일을 하는 이름 단추와 목록을 쓴다.
const ART_DIR="/assets/region/";
// 다가갈 때 스치는 구름.
export const CLOUD='<svg viewBox="-14 -40 170 110"><path d="M12 62a26 26 0 0 1 4-51 38 38 0 0 1 70-10 30 30 0 0 1 48 20 21 21 0 0 1-3 41z" fill="#fff"/><path d="M12 62a26 26 0 0 1-20-16c40 10 100 8 146-6a21 21 0 0 1-7 22z" fill="#d7e6ee"/></svg>';
// 전국 그림이 덮는 자리. 다가갈 때 옆이 비지 않게 바다를 넓게 그렸다. KOREA는 그중 멈춰 있을 때 보이는 자리다.
export const WORLD=[-820,-200,2980,2560],KOREA=[-70,-60,1480,2150];
// 전국 지도의 이름표 자리.
const SPOTS={서울:[368,385],인천:[112,455],경기:[545,535],강원:[850,300],충북:[745,655],충남:[262,790],대전:[545,905],세종:[470,770],전북:[438,1092],
  전남:[455,1555],광주:[318,1350],경북:[1010,800],대구:[950,1035],경남:[730,1230],부산:[1105,1335],울산:[1165,1185],제주:[290,1882]};
const wide=text=>/[a-z]/i.test(text)?.6:.94;
const plateWidth=(text,size)=>(text.length*wide(text)+1.1)*size;
// 안쪽 g는 시·군으로 다가가도 이름표가 커지지 않게 줄이는 자리다(region.css의 --plate).
function Plate({x,y,text,size,on,onClick}){
  const w=plateWidth(text,size),tall=size*1.6,box={x:-w/2,width:w,height:tall,rx:tall/2};
  return h("g",{className:"rg-plate"+(on?" on":""),transform:`translate(${x} ${y})`,onClick},h("g",null,h("rect",{...box,className:"under",y:-tall/2+size*.16}),
    h("rect",{...box,y:-tall/2,strokeWidth:size*.06}),h("text",{y:size*.35,style:{fontSize:size}},text)));
}
// 고른 땅. 흙 조각이 솟고 윗면에 잔디가 깔린다. k는 그림의 배율이다.
const EARTH=[[0,"#7d6241"],[-4,"#846846"],[-8,"#8f7350"],[-12,"#9b7d58"],[-15,"#4f8a3a"],[-19,"#5c9a43"],[-23,"#69a94d"]];
const LIFT=27;
// 이름표보다 작은 곳은 잔디가 가려지지 않게 키워서 띄운다. plate는 이름표의 너비다.
const zoomFor=(box,plate)=>Math.min(1.5,Math.max(1,plate*1.2/(box[2]-box[0])));
const grown=([x0,y0,x1,y1],z)=>{const x=(x0+x1)/2,y=(y0+y1)/2;return `translate(${x} ${y}) scale(${z}) translate(${-x} ${-y})`;};
function Sod({id,shape:{d,scale,box},k,plate=0}){
  const lift=(key,y,style)=>h("g",{key,transform:`translate(0 ${y*k})`},h("path",{d,transform:`scale(${scale.join(" ")})`,fillRule:"evenodd",vectorEffect:"non-scaling-stroke",strokeLinejoin:"round",...style}));
  const tile={width:220*k/scale[0],height:220*k/scale[1]};
  return h("g",{className:"rg-sod"},h("g",{transform:grown(box,zoomFor(box,plate))},
    h("defs",null,h("pattern",{id,patternUnits:"userSpaceOnUse",...tile},h("image",{href:ART_DIR+"grass.webp",preserveAspectRatio:"none",...tile}))),
    lift("shade",14,{fill:"#3a2a10",opacity:.24}),...EARTH.map(([y,fill])=>lift(y,y,{fill})),
    lift("base",-LIFT,{fill:"#bfe394"}),lift("grass",-LIFT,{fill:`url(#${id})`,stroke:"#4f8f3c",strokeWidth:1.2})));
}
const Spot=({shape,...x})=>h("path",{className:"spot",d:shape.d,transform:`scale(${shape.scale.join(" ")})`,...x});
const Art=({box,file,over,children})=>[h("img",{key:"art",src:ART_DIR+file+".webp",alt:"",draggable:false}),over&&h("img",{key:"over",className:"rg-over",src:ART_DIR+over+".webp",alt:"",draggable:false}),
  h("svg",{key:"map",className:"rg-map",viewBox:box.join(" "),preserveAspectRatio:"none","aria-hidden":true},...children)];
// 가까이 붙은 이름표를 겹치지 않게 벌린 자리. separate는 정수로 옮기므로 좁은 광역시도 어긋나지 않게 크게 늘려 잰다.
function spread(labels,box,gap=0,pad=0){
  const zoom=1000/box[2],spots=labels.map(x=>({x:(x.at[0]-box[0])*zoom,y:(x.at[1]-box[1])*zoom,w:plateWidth(x.text,x.size)*zoom,h:x.size*1.75*zoom}));
  return separate(spots,{width:1000,height:box[3]*zoom},{gap:gap*zoom,pad:pad*zoom}).map((m,i)=>({x:(spots[i].x+m.dx)/zoom+box[0],y:(spots[i].y+m.dy)/zoom+box[1]}));
}
// 이름표는 고른 곳을 맨 위에 그린다. size는 지도가 작아 읽을 수 없는지 재는 데 쓴다(map.js의 readable).
const names=(list,near=[],size)=>h("g",{key:"names",className:"rg-names","data-size":size},...near,...[...list].sort((a,b)=>a.on-b.on).map(({name,...x})=>h(Plate,{key:name,...x})));
// 묶음의 이름표 자리.
const HOMES={경기:[395,440],강원:[850,300],충북:[668,690],충남:[318,790],전북:[438,1092],전남:[390,1430],경북:[960,850],경남:[800,1215],제주:[290,1882]};
const small=texts=>texts.some(text=>wide(text)<.9&&text.length>5)?.72:1;
const provincePlaces=regions=>{
  // 도의 자리가 광역시의 자리를 덮지 않게 도를 먼저 그린다.
  const listed=REGIONS.filter(name=>regions.includes(name)).sort((a,b)=>isCity(a)-isCity(b)),k=small(listed.map(t));
  return listed.map(name=>({value:name,text:t(name),shape:outlineOf(name),at:SPOTS[name],size:(isCity(name)?52:66)*k}));
};
const groupPlaces=regions=>{
  const groups=groupsOf(regions),k=groups.some(g=>regionName(g.value).length>7)?.8:1;
  return groups.map(g=>({value:g.value,text:regionName(g.value),shape:groupLand(g.home),at:HOMES[g.home],size:66*k}));
};
const partPlaces=({parts,home})=>[...parts].reverse().map(name=>({value:name,text:t(name),shape:outlineOf(name),at:SPOTS[name],size:LANDS[home].box[3]/20}));
// 전국 그림. grouped는 첫 화면처럼 "서울·경기"로 묶어 고르는 지도이고, group은 다가가서 그 안의 시도를 고르는 묶음이다. 둘 다 없으면 17곳을 따로 고른다.
export function KoreaArt({regions=REGIONS,value,choose,grouped,group}){
  const places=group?partPlaces(group):grouped?groupPlaces(regions):provincePlaces(regions),box=group?LANDS[group.home].box:WORLD,k=group?box[2]/1475*1.05:1.25;
  const mine=grouped&&value?groupFor(groupsOf(regions),value):null,on=places.find(x=>x.value===(group||!mine?value:mine.value));
  const at=spread(places,box,group?places[0].size*.1:0);
  const plates=places.map((x,i)=>({name:x.value,x:at[i].x,y:at[i].y-(x===on||group&&!on?LIFT*k/1.25:0),text:x.text,size:x.size,on:x===on,onClick:()=>choose(x.value)}));
  const sod=on?h(Sod,{key:"sod"+on.value,id:"rg-grass",shape:on.shape,k,plate:plateWidth(on.text,on.size)}):group&&h(Sod,{key:"sod",id:"rg-grass",shape:joined(group.parts),k});
  // 다가가는 동안 묶인 그림 위로 시도를 나눈 그림이 나타난다.
  return h(Art,{box:WORLD,file:grouped?"korea":"korea-parts",over:(group||mine?.parts.length>1)&&"korea-parts",children:[sod,
    ...places.map(x=>h(Spot,{key:x.value,shape:x.shape,onClick:()=>choose(x.value)})),names(plates)]});
}
// 시·군이 많을수록 이름표가 작다.
const sizeFor=(tall,n)=>tall/(n>24?25:n>14?22:n>7?21:n>2?16:20);
// 한 시도의 시·군 지도. districts는 장소가 있는 시·군이고 value는 고른 곳이다. 하나도 고르지 않았으면 시도 전체를 잔디로 덮는다.
export function LandArt({province,districts,value,choose}){
  const {file,box,near=[]}=LANDS[province],k=box[2]/1475*1.05;
  const parts=districts.map(name=>({name,shape:shapeOf(name),text:districtName(name,true)})).filter(x=>x.shape),whole=wholeOf(province,districts);
  // 구의 그림이 없는 광역시는 도시 이름 하나만 적는다.
  const [x0,y0,x1,y1]=whole.box,shown=parts.length?parts:[{name:province,shape:{...whole,at:[(x0+x1)/2,(y0+y1)/2]},text:t(province)}],one=parts.find(x=>x.name===value);
  // 영어 이름은 길어서 시·군이 많은 도에서는 글자를 줄인다.
  const small=shown.length>15&&shown.some(x=>wide(x.text)<.9)?.76:1,base=sizeFor(box[3],shown.length)*small;
  const labels=[...shown.map(x=>({text:x.text,at:x.shape.at,size:base*(isCity(province)||x.name.endsWith("시")?1:.9)})),
    ...near.map(name=>{const b=outlineOf(name).box;return {text:t(name),at:[(b[0]+b[2])/2,(b[1]+b[3])/2],size:base*.95};})];
  // 목포와 무안처럼 붙어 있는 곳의 이름은 겹치지 않게 벌린다.
  const at=spread(labels,box,base*.1,base*.2);
  const plates=shown.map((x,i)=>({name:x.name,x:at[i].x,y:at[i].y-(!one||x===one?LIFT*k:0),text:x.text,size:labels[i].size,on:x===one,onClick:()=>choose(x.name)}));
  return h(Art,{box,file,children:[
    one?h(Sod,{key:"sod"+one.name,id:"rg-grass-near",shape:one.shape,k,plate:plateWidth(one.text,base)}):h(Sod,{key:"sod",id:"rg-grass-near",shape:whole,k}),
    ...shown.map(x=>h(Spot,{key:x.name,shape:x.shape,onClick:()=>choose(x.name)})),
    names(plates,near.map((name,i)=>{const l=labels[shown.length+i],p=at[shown.length+i];return h("g",{key:name,className:"rg-near",transform:`translate(${p.x} ${p.y})`},h("text",{y:l.size*.33,style:{fontSize:l.size}},l.text));}),base)]});
}
