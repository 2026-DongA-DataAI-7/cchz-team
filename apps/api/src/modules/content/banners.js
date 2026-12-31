import { canRecommend } from "../../../../web/src/shared/placePolicy.js";
import {existsSync,readFileSync,renameSync,writeFileSync,mkdirSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {canonical} from "../../../../web/src/shared/categories.js";
import {slides} from "../../../../web/src/shared/slides.js";
import {photo,clean} from "../reviews/index.js";
import {fail,record} from "../identity/index.js";
import {offerFor} from "../reservation/index.js";
import {catalogue} from "./index.js";
import {mode} from "../../infrastructure/db.js";
import {kept} from "../../infrastructure/kept.js";

const file=new URL("../../../../../data/local/banners.json",import.meta.url);
// 메모리 모드는 파일에, MySQL 모드는 app_record에 남긴다.
const persist=mode==="demo"&&!process.env.NODE_TEST_CONTEXT;
const rows=kept("banner");
for(const [id,x] of persist&&existsSync(file)?JSON.parse(readFileSync(file,"utf8")):slides.map((s,i)=>[s.image,{...s,id:s.image,order:i+1,active:true}]))rows.set(id,x);
// Only handlers for published in-app targets may be registered here.
const targets=new Map([["place",(target,items)=>items.some(p=>p.id===target.placeId&&canRecommend(p))],
  ["category",target=>slides.some(s=>s.target.category===canonical(target.category))]]);
targets.set("experience",(target,items)=>targets.get("place")(target,items)&&
  items.find(p=>p.id===target.placeId)?.products?.some(x=>x.type==="체험"&&x.title===target.experience));
targets.set("program",(target,items)=>targets.get("place")(target,items)&&
  !!offerFor(items.find(p=>p.id===target.placeId)));
function valid(target,items){
  return targets.get(target.type||"category")?.(target,items)===true;
}
export async function listBanners(admin=false){
  const items=await catalogue();
  return [...rows.values()].sort((a,b)=>a.order-b.order)
    .map(x=>({...x,valid:valid(x.target,items)})).filter(x=>admin||(x.active&&x.valid));
}
export async function saveBanner(b,actor){
  const items=await catalogue(), old=rows.get(b.id);
  if(b.id&&!old) fail("배너를 찾을 수 없어요.",404);
  if(!old&&rows.size>=24) fail("배너는 24개까지 등록할 수 있어요.");
  const target=b.placeId?b.experience?{type:"experience",placeId:clean(b.placeId,120),experience:clean(b.experience,150)}:
    {type:b.program===true?"program":"place",placeId:clean(b.placeId,120)}:old?.target;
  if(!target||(b.active&&!valid(target,items))) fail("게시된 콘텐츠를 선택해 주세요.");
  const image=b.image===old?.image?old?.image:photo(b.image);
  if(!image||!Number.isInteger(b.order)||b.order<0||b.order>999||typeof b.active!=="boolean") fail("배너 설정을 확인해 주세요.");
  const id=old?.id||randomUUID();
  const row={id,image,target,title:clean(b.title,65),text:typeof b.text==="string"&&b.text.trim()?clean(b.text,150):"",order:b.order,active:b.active};
  if(persist){
    const tmp=new URL("banners.tmp",file);
    try{
      mkdirSync(new URL(".",file),{recursive:true});
      writeFileSync(tmp,JSON.stringify([...new Map(rows).set(id,row)]),{mode:0o600});
      renameSync(tmp,file);
    }catch{fail("배너를 저장하지 못했어요.",503);}
  }
  rows.set(id,row);
  record(actor,"배너 저장",id);
  return {id};
}
