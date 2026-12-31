import {randomUUID} from "node:crypto";
import {kept} from "../../infrastructure/kept.js";
import * as tables from "../../infrastructure/tables/shops.js";
export const products=kept("products",{order:4,table:tables.products}),orders=kept("orders",{order:5,table:tables.orders}),
  likes=kept("product_likes"),questions=kept("product_questions");
// Import products from a reviewed listing once. Subsequent product edits go through store moderation,
// and so do goods first added by a partner edit that nobody reviewed.
export function importProducts(owner,place,unreviewed=false){
  const previous=[...products.values()].filter(p=>p.placeId===place.id&&p.sourceKey);
  const seen=new Set();
  for(const x of place.products.filter(p=>p.type==="상품")){
    const sourceKey=x.title.trim();
    if(seen.has(sourceKey))continue;
    seen.add(sourceKey);
    let p=previous.find(r=>r.sourceKey===sourceKey);
    if(!p){
      p={id:randomUUID(),owner,placeId:place.id,sourceKey,title:x.title,price:x.price,stock:x.stock??0,
        images:x.image?[x.image]:[],category:place.subcategory,description:x.description,blocks:x.blocks,
        included:[],excluded:[],caution:"",refund:"",state:unreviewed||!Number.isSafeInteger(x.price)||x.price<1?"pending":"public",revision:randomUUID()};
      products.set(p.id,p);
    }
    x.storeId=p.id;
  }
  for(const p of previous)if(!seen.has(p.sourceKey)&&p.state!=="deleted"){p.state="private";products.touch(p.id);}
}
export function displayedItems(p){
  const rows=(p.products||[]).filter(x=>x.type!=="상품");
  for(const item of products.values()){
    if(item.placeId!==p.id||item.state!=="public"||!Number.isSafeInteger(item.price)||item.price<1||!Number.isSafeInteger(item.stock))continue;
    rows.push({type:"상품",storeId:item.id,title:item.title,price:item.price,stock:item.stock,
      image:item.images[0]||"",description:item.description,blocks:item.blocks});
  }
  return rows;
}
