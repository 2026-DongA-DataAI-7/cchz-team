// 회원과 사업자가 올린 사진. 표에는 주소만 적고 사진은 app_photo에 한 번만 둔다.
import {createHash} from "node:crypto";
import {db,mode} from "../db.js";
import {kept,isLive} from "../kept.js";
const PATH="/api/photo/",waiting=kept("photos",{order:0,table:{
  once:true,
  load:async()=>[],
  save:(c,hash,data)=>c.execute("INSERT INTO app_photo(photo_hash,photo_data) VALUES(?,?) ON DUPLICATE KEY UPDATE created_at=CURRENT_TIMESTAMP(3)",[hash,Buffer.from(data,"base64")]),
  remove(){},
}});
export const isPhotoRef=src=>mode==="mysql"&&typeof src==="string"&&/^\/api\/photo\/[0-9a-f]{64}$/.test(src);
// data: 주소를 저장할 짧은 주소로 바꾼다. 메모리 모드에서는 그대로 둔다.
export function keepPhoto(src){
  if(!isLive())return src;
  const data=src.split(",")[1],hash=createHash("sha256").update(data).digest("hex");
  waiting.set(hash,data);
  return PATH+hash;
}
export async function readPhoto(hash){
  if(!db||!/^[0-9a-f]{64}$/.test(hash))return null;
  if(waiting.has(hash))return Buffer.from(waiting.get(hash),"base64");
  const [[row]]=await db.execute("SELECT photo_data FROM app_photo WHERE photo_hash=?",[hash]);
  return row?.photo_data||null;
}
// 아무 곳에서도 쓰지 않는 사진을 지운다. 방금 올린 사진은 하루 동안 둔다.
const PLACES=[["`member`","profile_image_ref"],["review_image","image_ref"],["content_image","image_ref"],["content_item","image_ref"],["content_item","extra_detail"],["content_revision","payload"],["app_record","record_data"]];
export async function sweepPhotos(){
  const used=new Set();
  for(const [table,column] of PLACES){
    const [rows]=await db.query(`SELECT CAST(${column} AS CHAR) v FROM ${table} WHERE CAST(${column} AS CHAR) LIKE '%/api/photo/%'`);
    for(const {v} of rows)for(const [,hash] of v.matchAll(/\/api\/photo\/([0-9a-f]{64})/g))used.add(hash);
  }
  const [rows]=await db.query("SELECT photo_hash hash FROM app_photo WHERE created_at<UTC_TIMESTAMP(3)-INTERVAL 1 DAY");
  const spare=rows.map(r=>r.hash).filter(hash=>!used.has(hash));
  // 지우는 사이 같은 사진을 다시 올렸으면 시각이 새로워져 남는다.
  for(const hash of spare)await db.execute("DELETE FROM app_photo WHERE photo_hash=? AND created_at<UTC_TIMESTAMP(3)-INTERVAL 1 DAY",[hash]);
  return spare.length;
}
