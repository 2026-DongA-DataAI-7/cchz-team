import {existsSync} from "node:fs";
// 표에는 assets/1/2.jpg처럼 적혀 있고 파일은 public/assets/places에 있다. 없는 사진은 보여 주지 않는다.
const shipped=new URL("../../../../web/public/assets/places/",import.meta.url),found=new Map();
function bundled(ref){
  const name=/^assets\/([\w-]+\/[\w.-]+)$/.exec(ref)?.[1];
  if(!name)return null;
  if(!found.has(name))found.set(name,existsSync(new URL(name,shipped)));
  return found.get(name)?"/assets/places/"+name:null;
}
// URL projection only. Original content_image rows and their rights stay intact.
export function projectSourceImages(raw,allowReference=false){
  const {sourceImages,...place}=raw;
  if(!sourceImages)return place;
  const values=typeof sourceImages==="string"?JSON.parse(sourceImages):sourceImages;
  const seen=new Set(),credits=[];
  for(const x of [...(Array.isArray(values)?values:[])].sort((a,b)=>Number(a.order)-Number(b.order)||Number(a.id)-Number(b.id))){
    if(typeof x.url!=="string"||seen.has(x.url))continue;
    const reference=[true,1,"1"].includes(x.reference);
    // Unknown reference state is held back as well.
    if(!allowReference&&(![false,0,"0"].includes(x.reference)||!x.rights))continue;
    const local=bundled(x.url);
    let url;
    try{url=new URL(local?"http://localhost"+local:x.url);}catch{continue;}
    if(!["http:","https:"].includes(url.protocol)||url.username||url.password)continue;
    seen.add(x.url);credits.push({url:local||x.url,source:x.source||"",rights:x.rights||"",reference});
  }
  if(!credits.length)return place;
  return {...place,cover:place.cover||credits[0].url,
    gallery:[...new Set([...(place.gallery||[]),...credits.map(x=>x.url)])],photoCredits:credits};
}
