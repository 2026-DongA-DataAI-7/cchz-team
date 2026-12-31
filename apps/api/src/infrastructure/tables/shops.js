// 사업자가 올린 가게와 관리자가 올린 축제를 content와 딸린 표에 담는다.
import {memberSQL,placeSQL} from "../db.js";
import {listingCategory,namesOf,parentOf} from "../../../../web/src/shared/categories.js";
import {resolveAddress} from "../../modules/tags/regions.js";
const KIND={체험:"experience",객실:"room",메뉴:"menu",행사:"event"};
const STATE={"임시 저장":"draft","검토 중":"pending","게시 승인":"approved",반려:"rejected"};
const businessSQL=`(SELECT business_id FROM business WHERE member_id=${memberSQL})`;
// 공개 상태와 영업 상태는 처음 만들 때만 정한다. 관리자가 내린 가게가 사업자의 수정으로 다시 열리지 않는다.
export async function saveContent(c,p,{owner=null,source}){
  // 분류 표의 이름은 고치지 않는다. 이전 이름으로 적힌 DB에서도 같은 분류를 찾는다.
  const group=parentOf(listingCategory(p.category,p.subcategory));
  const [[parent]]=await c.query("SELECT category_id id FROM category WHERE category_name IN (?) ORDER BY category_name=? DESC LIMIT 1",[namesOf(group),group]);
  if(!parent)throw Error("Unknown category "+p.category);
  const area=resolveAddress(p.address)[0]?.abbr||"";
  const values={category_id:parent.id,content_name:p.name,original_category:p.category,subcategory:p.subcategory??null,region_text:p.region||null,address:p.address||null,
    latitude:p.lat??null,longitude:p.lng??null,description:p.description||""},names=Object.keys(values);
  await c.execute(`INSERT INTO content(service_id,business_id,region_id,publication_status,operating_status,recommend_yn,${names.join()})
    VALUES(?,${owner?businessSQL:"?"},(SELECT region_id FROM region WHERE abbr=? ORDER BY region_id LIMIT 1),'public','open','Y',${names.map(()=>"?").join()})
    ON DUPLICATE KEY UPDATE region_id=VALUES(region_id),${names.map(n=>n+"=VALUES("+n+")").join()}`,[p.id,owner,area,...Object.values(values)]);
  const [[{id}]]=await c.execute("SELECT content_id id FROM content WHERE service_id=?",[p.id]);
  await c.execute(`INSERT INTO content_detail(content_id,opening_hours,closed_days,display_price_krw) VALUES(?,?,?,?)
    ON DUPLICATE KEY UPDATE opening_hours=VALUES(opening_hours),closed_days=VALUES(closed_days),display_price_krw=VALUES(display_price_krw)`,
    [id,p.hours||null,(p.info?.["휴무일"]||"").slice(0,255)||null,p.displayPrice??null]);
  await c.execute("DELETE FROM content_image WHERE content_id=?",[id]);
  const photos=[...new Set([p.cover,...(p.photos||[])].filter(Boolean))];
  for(const [i,src] of photos.entries())await c.execute("INSERT INTO content_image(content_id,image_ref,image_source,rights,is_reference,sort_order) VALUES(?,?,?,?,0,?)",[id,src,source,source,i+1]);
  // 상품은 주문이 가리키므로 스토어가 따로 관리한다.
  await c.execute("DELETE FROM content_item WHERE content_id=? AND item_type<>'product'",[id]);
  const [[{n}]]=await c.execute("SELECT COALESCE(MAX(sort_order),0) n FROM content_item WHERE content_id=?",[id]);
  for(const [i,x] of (p.products||[]).filter(x=>KIND[x.type]).entries())
    await c.execute("INSERT INTO content_item(content_id,item_type,title,description,price_krw,duration_minutes,image_ref,extra_detail,sort_order) VALUES(?,?,?,?,?,?,?,?,?)",
      [id,KIND[x.type],x.title,x.description||null,x.price??null,x.duration??null,x.image||null,JSON.stringify({id:x.id,group:x.group,best:x.best,soldOut:x.soldOut}),Number(n)+i+1]);
  await c.execute("UPDATE content_tag SET is_detached=1 WHERE content_id=?",[id]);
  for(const tag of p.tags||[])await c.execute("INSERT INTO content_tag(content_id,tag_id,is_assigned) SELECT ?,tag_id,1 FROM tag WHERE tag_name=? ON DUPLICATE KEY UPDATE is_assigned=1,is_detached=0",[id,tag]);
  return id;
}
const keepRevision=(c,key,owner,p,status)=>c.execute(`INSERT INTO content_revision(service_id,business_id,content_id,payload,review_status) VALUES(?,${businessSQL},${placeSQL},?,?)
  ON DUPLICATE KEY UPDATE content_id=VALUES(content_id),payload=VALUES(payload),review_status=VALUES(review_status),reviewed_at=IF(VALUES(review_status) IN ('approved','rejected'),UTC_TIMESTAMP(3),NULL)`,
  [key,owner,p.id,JSON.stringify(p),status]);
const revisions=(kind,after=async()=>{})=>({
  async load(c){
    const [rows]=await c.execute("SELECT r.payload p,m.service_id owner FROM content_revision r JOIN business b USING(business_id) JOIN `member` m USING(member_id) WHERE LEFT(r.service_id,?)=? ORDER BY r.revision_id",[kind.length+1,kind+":"]);
    return rows.map(r=>[r.owner,r.p]);
  },
  async save(c,owner,p){
    // 가격 변경 트리거가 처리자를 적는다.
    await c.execute(`SET @actor_id=${memberSQL}`,[owner]);
    await after(c,owner,p);
    await keepRevision(c,kind+":"+p.id,owner,p,kind==="live"?"approved":STATE[p.state]);
  },
  remove:(c,owner,p)=>c.execute("DELETE FROM content_revision WHERE service_id=?",[kind+":"+p.id]),
});
export const drafts=revisions("draft");
export const listings=revisions("live",(c,owner,p)=>saveContent(c,p,{owner,source:"사업자 제공"}));
// 상품은 content_item, 전체 내용은 extra_detail에 둔다.
const itemSQL="SELECT i.item_id FROM content_item i JOIN content p USING(content_id) WHERE i.item_type='product' AND i.extra_detail->>'$.id'=?";
export const products={
  async load(c){
    const [rows]=await c.query("SELECT i.extra_detail p FROM content_item i WHERE i.item_type='product' AND i.extra_detail->>'$.id' IS NOT NULL ORDER BY i.item_id");
    return rows.map(({p})=>[p.id,p]);
  },
  async save(c,id,p,before){
    const values=[p.title,p.description||null,p.price??null,p.stock??0,p.images?.[0]||null,JSON.stringify(p)];
    if(before)return c.execute("UPDATE content_item SET title=?,description=?,price_krw=?,stock_info=?,image_ref=?,extra_detail=? WHERE item_type='product' AND extra_detail->>'$.id'=?",[...values,id]);
    const [[place]]=await c.execute("SELECT content_id id FROM content WHERE service_id=? FOR UPDATE",[p.placeId]);
    if(!place)throw Error("Unknown shop");
    const [[{n}]]=await c.execute("SELECT COALESCE(MAX(sort_order),0)+1 n FROM content_item WHERE content_id=?",[place.id]);
    await c.execute("INSERT INTO content_item(title,description,price_krw,stock_info,image_ref,extra_detail,content_id,sort_order,item_type) VALUES(?,?,?,?,?,?,?,?,'product')",[...values,place.id,n]);
  },
  // 주문 기록이 가리킬 수 있어 지우지 않고 내린다.
  remove:(c,id)=>c.execute("UPDATE content_item SET extra_detail=JSON_SET(extra_detail,'$.state','deleted') WHERE item_type='product' AND extra_detail->>'$.id'=?",[id]),
};
export const orders={
  async load(c){
    const [rows]=await c.query(`SELECT o.*,i.extra_detail->>'$.id' productId,b.service_id buyer,b.nickname customer,s.service_id owner,n.service_id eventId,n.is_suppressed muted
      FROM store_order o JOIN content_item i USING(item_id) JOIN \`member\` b ON b.member_id=o.buyer_id JOIN \`member\` s ON s.member_id=o.seller_id JOIN notification n USING(notification_id) ORDER BY o.order_id`);
    return rows.map(o=>[o.service_id,{id:o.service_id,productId:o.productId,buyer:o.buyer,owner:o.owner,title:o.title_snapshot,customer:o.customer,quantity:Number(o.quantity),price:Number(o.unit_price_krw),
      note:o.request_note||"",at:new Date(o.created_at).toISOString(),status:o.status,...(o.muted?{}:{eventId:o.eventId}),notification:o.muted?"muted":"sent"}]);
  },
  async save(c,id,o,before){
    if(before)return c.execute("UPDATE store_order SET status=? WHERE service_id=?",[o.status,id]);
    const [[item]]=await c.execute(itemSQL,[o.productId]);
    await c.execute(`INSERT INTO store_order(service_id,item_id,buyer_id,seller_id,title_snapshot,unit_price_krw,quantity,request_note,status,created_at,notification_id)
      VALUES(?,?,${memberSQL},${memberSQL},?,?,?,?,?,?,(SELECT notification_id FROM notification WHERE member_id=${memberSQL} AND event_key_hash=UNHEX(SHA2(?,256))))`,
      [id,item?.item_id??null,o.buyer,o.owner,o.title,o.price,o.quantity,o.note||null,o.status,new Date(o.at),o.owner,"order:"+id]);
  },
  remove(){throw Error("Orders are kept");},
};
