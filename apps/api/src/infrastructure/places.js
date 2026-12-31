// MySQL의 장소 목록을 메모리에 한 벌 둔다. 요청마다 9천 곳을 다시 읽지 않는다.
import {db,catalogueRows} from "./db.js";
let rows=[],mark=null,version=0;
export const places=()=>rows;
export const placesVersion=()=>version;
const use=next=>{rows=next;version++;};
// 표를 밖에서 고쳤는지 가볍게 본다. 처음 공개하거나 자료를 더 넣으면 값이 달라진다.
const SIGNATURE=`SELECT (SELECT CONCAT(COUNT(*),'/',COALESCE(SUM(CRC32(CONCAT_WS('|',content_id,publication_status,operating_status,recommend_yn,duplicate_of,category_id,subcategory,content_name,region_text,address,latitude,longitude,description))),0)) FROM content WHERE business_id IS NULL) a,
  (SELECT CONCAT(COUNT(*),'/',COALESCE(SUM(CRC32(CONCAT_WS('|',content_id,opening_hours,closed_days,phone,display_price_krw,website_url,walk_in,reservation_visit,extra_detail))),0)) FROM content_detail) b,
  (SELECT CONCAT(COUNT(*),'/',COALESCE(SUM(CRC32(CONCAT_WS('|',content_id,image_ref,image_source,rights,is_reference,sort_order))),0)) FROM content_image) c,
  (SELECT CONCAT(COUNT(*),'/',COALESCE(SUM(CRC32(CONCAT_WS('|',content_id,tag_id,is_original,is_assigned,is_detached))),0)) FROM content_tag) d,
  (SELECT CONCAT(COUNT(*),'/',COALESCE(SUM(CRC32(CONCAT_WS('|',content_id,event_kind,start_date,end_date,yearly_yn,always_yn,closed_on,notice_days))),0)) FROM content_event) e`;
const signature=async()=>JSON.stringify((await db.query(SIGNATURE))[0][0]);
export async function loadPlaces(){
  const now=await signature();
  if(now===mark)return false;
  use(await catalogueRows(true));
  mark=now;
  return true;
}
// 한 곳만 고쳤을 때 쓴다.
export async function reloadPlace(id){
  const [next]=await catalogueRows(true,db,id),at=rows.findIndex(p=>p.id===id);
  if(at<0&&!next)return;
  use(at<0?[...rows,next]:next?rows.with(at,next):rows.toSpliced(at,1));
}
export function watchPlaces(after=()=>{},every=60000){
  let busy=false;
  setInterval(async()=>{
    if(busy)return;
    busy=true;
    try{if(await loadPlaces())after(rows);}
    catch(e){console.warn("[db] 장소 목록을 다시 읽지 못했습니다.",e.code||"");}
    finally{busy=false;}
  },every).unref();
}
