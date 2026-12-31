import { isOperating } from "../../../../web/src/shared/placePolicy.js";
import {projectMedia} from "../content/media.js";
import {randomUUID,createHash} from "node:crypto";
import {fail,role,requireUser,user,members,record} from "../identity/index.js";
import {published} from "../partners/listings.js";
import {catalogue} from "../content/index.js";
import {images,number,text,postFields} from "../content/fields.js";
import {visible,clean} from "../reviews/index.js";
import {send,inbox} from "../notifications/events.js";
import {products,orders,likes,questions} from "./catalog.js";
const hash=s=>createHash("sha256").update(s).digest("hex");
const policy="판매와 배송은 입점 사업자가 담당합니다.";
const statusCheck=(ok)=>{if(!ok)fail("상품 상태를 다시 확인하세요.",409);};
const own=(p,u)=>{if(!p||p.owner!==u.id)fail("접근 권한이 없습니다.",403);};
const chips=(a,label)=>{
  if(!Array.isArray(a)||a.length>20)fail("항목은 20개까지 등록할 수 있어요.");
  if(a.some(x=>typeof x!=="string"||!x.trim()||x.length>60))fail(label+"은 항목당 1~60자로 입력하세요.");
  return [...new Set(a.map(x=>x.trim()))];
};
function fields(b){
  if(typeof b.title!=="string"||!b.title.trim()||b.title.length>100)fail("상품명은 1~100자로 입력하세요.");
  if(typeof b.category!=="string"||!b.category.trim()||b.category.length>40)fail("상품 분류는 1~40자로 입력하세요.");
  if(!Number.isInteger(+b.price)||+b.price<1||+b.price>1000000000)fail("상품 가격은 1원~10억 원입니다.");
  if(b.stock==null||b.stock===""||!Number.isInteger(+b.stock)||+b.stock<0||+b.stock>999999)fail("재고는 0~999999개로 입력하세요.");
  const price=number(b.price,1000000000,1),stock=number(b.stock,999999);
  if(price==null||!Number.isInteger(stock))fail("가격과 재고를 확인하세요.");
  return {title:clean(b.title,100),category:clean(b.category,40),price,stock,images:images(b.images??[],20),
    ...postFields(b,"상품 상세 소개",true),included:chips(b.included||[],"포함 사항"),excluded:chips(b.excluded||[],"불포함 사항"),
    caution:text(b.caution,500),refund:text(b.refund,500)};
}
const sellerId=id=>hash("seller:"+id).slice(0,32);
const safeOrder=({buyer,owner,...o})=>({...o,sellerId:sellerId(owner),total:o.price*o.quantity});
const safeQuestion=({owner,buyer,...q})=>q;
export function orderStats(){
  const rows=[...orders.values()];
  return {orders:rows.length,sent:rows.filter(o=>o.notification!=="muted").length};
}
export async function storeRoute(req,url,body){
  const path=url.pathname.slice(5),post=req.method==="POST";
  if(!["store","partner/store","admin/store"].includes(path)||(!post&&req.method!=="GET"))return;
  const admin=path==="admin/store",partner=path==="partner/store";
  if(post&&path==="store")requireUser(req);
  const u=admin?role(req,"admin"):partner?role(req,"partner"):post?role(req,"member"):user(req);
  const b=post?await body(req):Object.fromEntries(url.searchParams);
  if(!b||typeof b!=="object")fail("요청 형식 오류");
  const places=new Map((await catalogue()).filter(isOperating).map(p=>[p.id,p]));
  const people=new Map(members().filter(m=>m.status==="active").map(m=>[m.id,m]));
  const shops=[];
  for(const [owner,x] of published)if(places.has(x.id)&&people.has(owner))
    shops.push({owner,company:people.get(owner).company||x.name,placeId:x.id});
  const sellers=new Map(shops.map(x=>[x.owner,x]));
  const linked=new Map(shops.map(x=>[x.placeId,x.owner]));
  const items=[...products.values()],allOrders=[...orders.values()];
  const isLive=p=>p&&p.state==="public"&&Number.isSafeInteger(p.price)&&p.price>=1&&Number.isSafeInteger(p.stock)&&linked.get(p.placeId)===p.owner;
  const item=items.find(p=>p.id===b.id);
  const sales=new Map();
  for(const o of allOrders)if(o.status!=="declined")sales.set(o.productId,(sales.get(o.productId)||0)+o.quantity);
  const media=p=>admin||partner?p.images:projectMedia({id:p.placeId,gallery:p.images}).gallery;
  const card=p=>({id:p.id,placeId:p.placeId,sellerId:sellerId(p.owner),company:sellers.get(p.owner)?.company||p.company,
    title:p.title,category:p.category,price:p.price,stock:p.stock,image:media(p)[0],likes:likes.get(p.id)?.size||0,
    liked:likes.get(p.id)?.has(u?.id)||false,popularity:sales.get(p.id)||0,revision:p.revision});
  const full=p=>({...card(p),images:media(p),blocks:admin||partner?p.blocks:projectMedia({id:p.placeId,blocks:p.blocks}).blocks,description:p.description,included:p.included,excluded:p.excluded,caution:p.caution,refund:p.refund});
  if(!post&&(partner||admin)){
    const owned=x=>admin||x.owner===u.id;
    const place=places.get(sellers.get(u.id)?.placeId);
    return {place:place?.name,places:shops.filter(s=>s.owner===u.id).map(s=>({id:s.placeId,name:places.get(s.placeId).name})),items:items.filter(p=>owned(p)&&p.state!=="deleted").map(p=>({...full(p),state:p.state,place:places.get(p.placeId)?.name})),
      orders:allOrders.filter(owned).map(o=>{
        const event=inbox(o.owner).find(n=>n.id===o.eventId);
        return {...safeOrder(o),company:sellers.get(o.owner)?.company,notification:event?.readAt?"read":o.notification};
      }).sort((a,b)=>new Date(b.at)-new Date(a.at)),
      questions:partner?[...questions.values()].filter(owned).map(safeQuestion):[]};
  }
  if(!post){
    const live=items.filter(isLive);
    const mine=u?.role==="member"?allOrders.filter(o=>o.buyer===u.id).map(safeOrder).sort((a,b)=>new Date(b.at)-new Date(a.at)):[];
    if(!b.id)return {policy,orders:mine,items:live.filter(p=>(!b.placeId||b.placeId===p.placeId)&&(!b.sellerId||sellerId(p.owner)===b.sellerId)).map(card)};
    if(!isLive(item))fail("판매 중인 상품이 없어요.",404);
    const place=places.get(item.placeId),seller=live.filter(p=>p.owner===item.owner);
    const reviews=visible(place.id,null).map(({score,text,images,author})=>({score,text,images,author}));
    return {policy,item:full(item),seller:{name:sellers.get(item.owner).company,count:seller.length,
      likes:seller.reduce((n,p)=>n+(likes.get(p.id)?.size||0),0),items:seller.map(card)},
      place:{id:place.id,name:place.name,address:place.address,description:place.description,lat:place.lat,lng:place.lng,facilities:place.info?.["시설·편의정보"],parking:place.info?.["주차·교통"]},
      reviews,related:live.filter(p=>p.id!==item.id&&(p.category===item.category||p.owner===item.owner))
        .sort((a,b)=>Number(a.owner===item.owner)-Number(b.owner===item.owner)).slice(0,12).map(card),
      questions:[...questions.values()].filter(q=>q.buyer===u?.id&&q.productId===item.id).map(safeQuestion)};
  }
  if(partner&&b.action==="respond"){
    const o=allOrders.find(x=>x.id===b.id);own(o,u);
    statusCheck(o.status==="requested"&&["accepted","declined"].includes(b.status));
    o.status=b.status;
    orders.touch(o.id);
    if(o.status==="declined"){
      const product=products.get(o.productId);
      product.stock+=o.quantity;
      product.revision=randomUUID();
      products.touch(product.id);
    }
    send(o.buyer,"order","status:"+o.id,"주문 요청 처리 · "+o.title,{page:"store",id:o.productId});
    return {ok:true};
  }
  if(partner&&b.action==="answer"){
    const q=questions.get(b.id);own(q,u);q.answer=clean(b.answer,500);questions.touch(q.id);
    send(q.buyer,"reply","answer:"+q.id,"상품 문의 답변 · "+q.title,{page:"store",id:q.productId});
    return {ok:true};
  }
  if(admin||partner){
    if(partner&&b.id)own(item,u);
    if(admin||b.id)statusCheck(item&&item.state!=="deleted"&&(!b.revision||item.revision===b.revision));
    const target=item?.placeId||b.placeId;
    const shop=target?shops.find(s=>s.owner===u.id&&s.placeId===target):sellers.get(u.id);
    let next;
    if(partner&&b.action==="save"){
      if(item&&b.originalStock!=null)statusCheck(item.stock===b.originalStock);
      if(item)statusCheck(Boolean(b.revision)&&item.revision===b.revision);
      if(!item&&!shop)fail("게시된 사업장이 필요해요.",403);
      next={...(item||{id:randomUUID(),owner:u.id,placeId:shop.placeId}),...fields(b),state:"pending"};
    }else{
      const state=(admin?{approve:"public",hide:"hidden"}:{hide:"private",delete:"deleted",soldout:item?.state})[b.action];
      statusCheck(item&&typeof state==="string");
      if(state==="public"&&admin)statusCheck(item.state!=="private"&&Number.isSafeInteger(item.price)&&item.price>=1&&linked.get(item.placeId)===item.owner);
      next={...item,state,...(b.action==="soldout"?{stock:0}:{})};
    }
    next.revision=randomUUID();
    products.set(next.id,next);
    record(u,"스토어 · "+b.action,next.title);
    return {ok:true};
  }
  if(b.action==="order"){
    if(typeof b.requestId!=="string"||!b.requestId.trim()||b.requestId.length>100)
      fail("주문 요청 식별자(requestId)가 필요합니다.",400);
    const id=hash(u.id+":"+b.requestId.trim());
    const existing=allOrders.find(o=>o.id===id);
    if(existing){statusCheck(existing.productId===b.id&&existing.quantity===b.quantity&&b.price===existing.price&&existing.note===text(b.note,500));return safeOrder(existing);}
    if(!isLive(item))fail("판매 중인 상품이 없어요.",404);
    statusCheck(b.accept===true&&b.revision===item.revision&&b.price===item.price&&Number.isInteger(b.quantity)&&b.quantity>0&&b.quantity<=99&&item.stock>=b.quantity);
    const o={id,productId:item.id,buyer:u.id,owner:item.owner,title:item.title,customer:u.nickname,quantity:b.quantity,
      price:item.price,note:text(b.note,500),at:new Date().toISOString(),status:"requested"};
    item.stock-=o.quantity;
    item.revision=randomUUID();
    products.touch(item.id);
    o.eventId=send(item.owner,"order","order:"+id,"주문 요청 · "+o.title,{page:5,id});
    o.notification=o.eventId?"sent":"muted";orders.set(id,o);
    return safeOrder(o);
  }
  if(!isLive(item))fail("판매 중인 상품이 없어요.",404);
  if(b.action==="like"){
    const set=likes.get(item.id)||new Set();
    if(b.value===true)set.add(u.id);else set.delete(u.id);
    likes.set(item.id,set);return {ok:true};
  }
  if(b.action==="ask"){
    const id=randomUUID();
    questions.set(id,{id,owner:item.owner,buyer:u.id,productId:item.id,title:item.title,text:clean(b.text,500)});
    send(item.owner,"inquiry","product:"+id,"상품 문의 · "+item.title,{page:5,id});
    return {ok:true};
  }
  fail("요청 형식 오류");
}
