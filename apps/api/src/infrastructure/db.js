import {eventOf,eventRows} from "./events.js";
const requested=process.env.DB_MODE||process.env.DATA_MODE||'memory';
export const mode=requested==='memory'?'demo':requested;
if(!['demo','mysql'].includes(mode))throw Error('DB_MODE must be memory or mysql');
export let db=null;
export async function connect(){
  if(mode!=='mysql')return;
  const mysql=await import('mysql2/promise').catch(()=>{throw Error("MySQL 연결 도구가 없습니다. 이 폴더에서 npm install을 한 번 실행하세요.");});
  const host=process.env.DB_HOST||'127.0.0.1';
  // MySQL 8의 기본 계정은 첫 접속에서 서버의 공개 키를 받아 암호를 감싼다. 같은 컴퓨터일 때만 허용한다.
  const allowPublicKeyRetrieval=['127.0.0.1','localhost','::1'].includes(host);
  db=mysql.createPool({host,allowPublicKeyRetrieval,port:+(process.env.DB_PORT||3306),user:process.env.DB_USER,database:process.env.DB_NAME||'nadeuri',password:process.env.DB_PASSWORD,connectionLimit:10,charset:'utf8mb4',timezone:'Z',supportBigNumbers:true,bigNumberStrings:true});
  db.on('connection',c=>c.query("SET time_zone='+00:00', @actor_id=NULL"));
  try{await db.query("SELECT photo_hash,photo_data,created_at FROM app_photo LIMIT 0");await db.query("SELECT record_kind,record_key,record_data,updated_at FROM app_record LIMIT 0");}
  catch(e){
    const why={ER_NO_SUCH_TABLE:"DB를 5.0.0으로 올려야 합니다. database/migrations/migrate_v4.9.15_to_v5.0.0.sql을 처음부터 실행하세요.",ER_BAD_FIELD_ERROR:"app_record나 app_photo 표의 구조가 다릅니다. docs/mysql-setup.md의 2번을 확인하세요."}[e.code];
    throw why?Object.assign(Error(why),{code:"DB_VERSION"}):e;
  }
  await claim();
  await db.query("SELECT extra_detail FROM content_item LIMIT 0");
  await db.query("SELECT order_id FROM store_order LIMIT 0");
  await db.query("SELECT event_count FROM content_activity_stats LIMIT 0");
  await db.query("SELECT interest_version,interest_consented_at FROM `member` LIMIT 0");
  await db.query("SELECT open_method FROM member_area LIMIT 0");
  await db.query("SELECT log_id FROM member_area_log LIMIT 0");
  await db.query("SELECT event_id FROM content_event LIMIT 0");
  await db.query("SELECT service_id, subcategory FROM public_recommendable_content LIMIT 0");
}
// 회원과 가게 정보를 메모리에 함께 들고 있으므로 한 DB에는 서버를 하나만 켠다.
async function claim(){
  const c=await db.getConnection();
  const [[{got}]]=await c.query("SELECT GET_LOCK(CONCAT('nadeuri-server-',LEFT(SHA2(DATABASE(),256),32)),0) got");
  if(Number(got)!==1){c.release();throw Object.assign(Error("이 DB를 쓰는 서버가 이미 켜져 있습니다. 먼저 켠 창을 닫아 주세요."),{code:"SERVER_RUNNING"});}
  let ended=false;
  const lost=()=>{
    if(ended)return;
    ended=true;clearInterval(beat);c.destroy();
    console.error("[db] MySQL 연결이 끊겼습니다. 다시 연결합니다.");
    reclaim();
  };
  const beat=setInterval(()=>c.query("SELECT 1").catch(lost),20000).unref();
  c.on("error",lost);
}
// 끊긴 사이 다른 서버가 이 DB를 쓰기 시작했으면 두 서버의 내용이 어긋나므로 멈춘다.
function reclaim(){
  setTimeout(()=>claim().then(()=>console.log("[db] MySQL에 다시 연결했습니다."),e=>{
    if(e.code!=="SERVER_RUNNING")return reclaim();
    console.error(e.message);
    process.exit(1);
  }),3000);
}
export async function transaction(work,actor=null,pool=db){
  const c=await pool.getConnection();
  try{
    await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await c.beginTransaction();
    await c.execute('SET @actor_id=(SELECT member_id FROM `member` WHERE service_id=?)',[actor]);
    const value=await work(c);
    await c.commit();
    return value;
  }catch(e){await c.rollback();throw e;}
  finally{try{await c.query('SET @actor_id=NULL');c.release();}catch{c.destroy();}}
}
// One lock order for hold, confirmation, cancellation and external blocks.
export function withSlot(contentId,startsAt,actor,work,pool=db){
  return transaction(async c=>{
    const [rows]=await c.execute('SELECT s.* FROM reservation_slot s JOIN booking_offer o ON s.offer_id=o.offer_id JOIN content p ON p.content_id=o.content_id WHERE p.service_id=? AND s.starts_at=? FOR UPDATE',[contentId,startsAt]);
    if(!rows.length)throw Object.assign(Error('예약 조건을 확인해 주세요.'),{status:409});
    return work(c,rows[0]);
  },actor,pool);
}
const bool=v=>v==null?null:!!Number(v);
// 화면이 쓰는 상세 정보 이름으로 바꾼다.
function infoOf(closed,checkIn,checkOut){
  const info={...(closed?{"휴무일":closed}:{}),...(checkIn?{"체크인":checkIn}:{}),...(checkOut?{"체크아웃":checkOut}:{})};
  return Object.keys(info).length?{info}:{};
}
// 날짜를 모르는 축제는 추천 대상이 아니지만, 관리자가 기간을 정할 수 있게 함께 읽는다. 기간이 없으면 사용자에게 나가지 않는다.
export async function catalogueRows(admin=false,pool=db,id=null){
  const source=admin?"content":"public_recommendable_content";
  const filter=admin?"WHERE p.publication_status IN ('public','suspended') AND (p.recommend_yn='Y' OR EXISTS (SELECT 1 FROM content_event e WHERE e.content_id=p.content_id)) AND p.duplicate_of IS NULL AND p.is_demo=0 AND p.business_id IS NULL AND p.service_id NOT LIKE 'festival-%'":"WHERE p.is_demo=0";
  const [rows]=await pool.query(`SELECT p.service_id id,p.content_name name,p.region_text region,p.address,c.category_name category,p.original_category originalCategory,1 normalized,
    p.description,p.latitude lat,p.longitude lng,p.is_demo demo,p.source_record_id sourceId,s.source_name source,
    COALESCE(p.subcategory,JSON_UNQUOTE(JSON_EXTRACT(d.extra_detail,'$.subcategory'))) subcategory,d.opening_hours hours,d.closed_days closedDays,d.extra_detail->'$."체크인"' checkIn,d.extra_detail->'$."체크아웃"' checkOut,d.extra_detail->'$.menus' menus,d.phone,d.display_price_krw displayPrice,d.website_url website,d.walk_in walkIn,d.reservation_visit reservationVisit,d.selection_year selectionYear,
    (SELECT JSON_OBJECT('placeId',p.service_id,'type',o.booking_type,'unitPrice',o.unit_price_krw,'minMinutes',o.min_minutes,'maxMinutes',o.max_minutes,'capacity',o.capacity,'times',JSON_ARRAY()) FROM booking_offer o WHERE o.content_id=p.content_id AND o.is_active=1) liveOffer,
    CASE p.operating_status WHEN 'open' THEN '정상 영업' WHEN 'temporary_closed' THEN '휴업' WHEN 'closed' THEN '폐업' ELSE '미확인' END operation,
    (p.publication_status='suspended') suspended,
    (SELECT JSON_ARRAYAGG(JSON_OBJECT('url',im.image_ref,'source',im.image_source,'rights',im.rights,'reference',im.is_reference,'order',im.sort_order,'id',CAST(im.image_id AS CHAR)))
       FROM content_image im WHERE im.content_id=p.content_id ${admin?"":"AND im.is_reference=0"}) sourceImages,
    (SELECT JSON_ARRAYAGG(t.tag_name) FROM active_content_tag a JOIN tag t USING(tag_id) WHERE a.content_id=p.content_id) tags,
    ${eventRows("p.content_id")} events
    FROM ${source} p JOIN category c ON c.category_id=p.category_id LEFT JOIN content_detail d USING(content_id) LEFT JOIN source s USING(source_id) ${filter}${id==null?"":" AND p.service_id=?"} ORDER BY p.service_id`,id==null?[]:[id]);
  // The driver returns BIGINT expressions as strings, and "0" is truthy.
  return rows.map(({events,closedDays,checkIn,checkOut,menus,...p})=>({...p,normalized:true,...(menus?.length?{menus}:{}),...infoOf(closedDays,checkIn,checkOut),walkIn:bool(p.walkIn),reservationVisit:bool(p.reservationVisit),...(events?{event:eventOf(events)}:{}),description:p.description??"",region:p.region??"",suspended:!!Number(p.suspended),active:true,demo:!!p.demo,tags:p.tags||[],lat:p.lat==null?null:Number(p.lat),lng:p.lng==null?null:Number(p.lng),displayPrice:p.displayPrice==null?null:Number(p.displayPrice),visit:p.walkIn?'상시':p.reservationVisit?'예약':'미확인'}));
}
export const memberSQL='(SELECT member_id FROM `member` WHERE service_id=?)';
export const placeSQL='(SELECT content_id FROM content WHERE service_id=?)';
