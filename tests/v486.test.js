import test from "node:test";
import assert from "node:assert/strict";
import {projectSourceImages} from "../apps/api/src/modules/content/source-images.js";
const photo=(url,order,reference=true,rights="Type1")=>({url,order,id:order,reference,source:"source",rights});
test("image references are ordered, deduplicated, scoped and excluded from public projection",()=>{
  const ref=photo("https://example.test/a.jpg",1),approved=photo("https://example.test/b.jpg",2,0),
    missingRights=photo("http://example.test/c.jpg",3,0,""),
    bad=photo("javascript:alert(1)",0,0);
  const raw={id:"place",sourceImages:[approved,ref,{...ref,order:3},missingRights,bad]};
  const local=projectSourceImages(raw,true);
  assert.equal(local.cover,ref.url);
  assert.deepEqual(local.gallery,[ref.url,approved.url,missingRights.url]);
  assert.equal(local.photoCredits[0].reference,true);
  assert.equal(local.sourceImages,undefined);
  const live=projectSourceImages(raw,false);
  assert.deepEqual(live.gallery,[approved.url]);
  assert.equal(live.photoCredits[0].reference,false);
  assert.equal(raw.sourceImages.length,5);
  assert.deepEqual(projectSourceImages({id:"empty",sourceImages:[ref]},false),{id:"empty"});
});
test("SQL aggregation uses existing content_image and excludes reference-only images from public rows",async()=>{
 const {catalogueRows}=await import("../apps/api/src/infrastructure/db.js");
 const mock=admin=>({query:async(sql)=>{
  assert.match(sql,/FROM content_image im WHERE im.content_id=p.content_id/);
  assert.equal(sql.includes("AND im.is_reference=0"),!admin);
  return [[{id:"place",sourceImages:[]}]];
 }});
 await catalogueRows(false,mock(false));await catalogueRows(true,mock(true));
});
