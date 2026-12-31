import "./fixture-env.js";
import {readFileSync} from "node:fs";
import {signupBody} from "./setup.js";
import { account, verifyBody } from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../apps/api/src/server.js";

test("store registration, review, seller profile, order and private notifications", async (t) => {
  const server = createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  async function req(path, body, cookie = "", status = 200) {
    const res = await fetch(base + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { cookie, "Content-Type": "application/json" },
      body: body ? JSON.stringify(path==="register"?await signupBody(base+"/api/",body):body) : undefined,
    });
    const data = await res.json();
    assert.equal(res.status, status, path + " " + (data.error || ""));
    return { ...data, c: res.headers.get("set-cookie")?.split(";")[0] };
  }
  for (const path of ["/partner/main.js", "/admin/tags.js", "/admin/main.js"])
    assert.equal((await fetch(base + path)).status, 403);
  const admin = (await req("login", account)).c;
  assert.equal(
    (await fetch(base + "/admin/main.js", { headers: { cookie: admin } }))
      .status,
    200,
  );
  async function create(id, number) {
    const d = {
      id,
      password: "safeTest123",
      nickname: "새벽",
      terms: true,
      privacy: true,
      email: id + "@example.test",
      ...(number
        ? {
            kind: "partner",
            company: id,
            representative: "테스트",
            opened: "2022-12-15",
            sector: "공방",
            address: "서울",
            number,
          }
        : {}),
    };
    const r = await req("register", d, "", 201);
    await req("check", { id }, "", 409);
    await req(
      "pending",
      { request: r.request, password: d.password, action: "resend" },
      "",
      400,
    );
    await req("verify", verifyBody(r, d.password));
    if (number)
      await req("admin/decision", { id: r.request, action: "approve" }, admin);
    return await req("login", d);
  }
  const x = await create("first"),
    y = await create("second"),
    a = await create("shopa", "1234567890"),
    b = await create("shopb", "0234567890");
  assert.notEqual(x.tag, y.tag);
  await req("admin/overview", null, x.c, 403);
  await req("partner/overview", null, x.c, 403);
  const src="data:image/jpeg;base64,"+readFileSync("apps/web/public/assets/craft.jpg").toString("base64");
  const blocks=[{text:"작업실 소개".repeat(180),size:24,bold:true,runs:[{text:"작업실",size:23,bold:true},{text:" 소개"+"작업실 소개".repeat(179),size:24}]},...Array.from({length:21},(_,i)=>({src,text:"사진 "+i})),{text:"마지막 문단"}];
  const partial=await req("partner/entry",{category:"공방",blocks,products:[{type:"체험",title:""}]},a.c);
  assert.equal(partial.state,"임시 저장");
  assert.equal(partial.blocks.length,23);
  const invalid=await req("partner/entry",{category:"공방",submit:true,revision:partial.revision},a.c,400);
  assert.match(invalid.error,/장소 이름/);
  const entry = await req(
    "partner/entry",
    {
      category: "공방",
      name: "시연공방",
      region: "서울",
      address: "서울",
      description: "체험",blocks,info:{"휴무일":"월요일, 화요일"},
      products:[{type:"체험",title:"물레",blocks}],
      submit: true,revision:partial.revision,
    },
    a.c,
  );
  await req("places/" + entry.id, null, "", 404);
  await req("admin/publish", { owner: a.id, review: entry.reviewId, approve: true }, admin);
  const place = entry.id;
  const live=(await req("places/"+place)).place;
  assert.equal(live.blocks[0].size,24);
  assert.equal(live.blocks[0].runs[0].size,23);
  assert.equal(live.products[0].blocks[0].runs[0].text,"작업실");
  const compact=await req("catalogue");
  const card=Object.values(compact).find(x=>x?.id===place);
  assert.ok(card);assert.ok(!card.blocks&&!card.products[0].blocks);
  assert.equal(live.info["휴무일"],"월요일, 화요일");
  assert.equal(live.products[0].blocks[21].text,"사진 20");
  assert.equal(live.products[0].description,blocks[0].text+"\n마지막 문단");
  const feedback={action:"save",place,score:0.5,text:"처음 방문한 공방에서 물레 체험을 했습니다."};
  await req("reviews",feedback,x.c);
  const review=(await req("reviews?place="+place))[0];
  assert.equal(review.score,0.5);
  await req("reviews",{...feedback,id:review.id,score:4.5},x.c);
  assert.equal((await req("places/"+place)).place.rating.mean,4.5);
  await req("reviews",{...feedback,id:review.id,score:4.25},x.c,400);
  const images=["craft","brew1"].map(name=>"data:image/jpeg;base64,"+readFileSync("apps/web/public/assets/"+name+".jpg").toString("base64"));
  while(images.length<20)images.push(images[0]);
  const draft={images,blocks,action:"save",title:"분청 찻잔",category:"도자기",price:23000,stock:3,description:"손으로 빚은 찻잔",included:["상자"],excluded:["받침"],refund:"개봉 전 문의"};
  const desk=async()=> (await req("admin/store",null,admin)).items;
  const {storeRoute}=await import("../apps/api/src/modules/order/index.js");
  const post=(path,cookie,body)=>storeRoute({method:"POST",headers:{cookie}},new URL("http://localhost/api/"+path),async()=>body);
  for(const bad of [{price:0},{stock:1.5},{images:[...images,images[0]]}])
    await assert.rejects(post("partner/store",a.c,{...draft,...bad}),{status:400});
  await req("partner/store",draft,a.c);
  await req("partner/store",{...draft,title:"다기 세트"},a.c);
  const [p,q]=await desk();
  assert.equal(p.state,"pending");
  assert.equal((await req("store")).items.length,0);
  await req("partner/store",{action:"hide",id:p.id},b.c,403);
  for(const product of [p,q])await req("admin/store",{action:"approve",id:product.id,revision:product.revision},admin);
  const list=(await req("store")).items;
  assert.equal(list.length,2);
  const {item,seller,related,place:shop}=await req("store?id="+p.id);
  assert.deepEqual(item.images,images);
  assert.equal(item.blocks[21].text,"사진 20");
  assert.equal(item.blocks[0].runs[0].size,23);
  assert.equal(shop.id,place);
  await req("store",{action:"like",id:p.id,value:true},x.c);
  assert.equal((await req("store?id="+p.id,null,x.c)).item.liked,true);
  assert.equal((await req("store?id="+p.id,null,y.c)).item.liked,false);
  await req("store",{action:"order",id:p.id},"",401);
  assert.equal((await req("places/"+shop.id)).place.name,shop.name);
  assert.equal(seller.count,2);
  assert.equal((await req("store?sellerId="+item.sellerId)).items.length,2);
  assert.equal(related[0].id,q.id);
  const buy={action:"order",id:p.id,price:item.price,revision:item.revision,quantity:2,accept:true,requestId:"request-1",note:"선물 포장"};
  const {products}=await import("../apps/api/src/modules/order/catalog.js");
  const raw=products.get(p.id);
  for(const patch of [{price:0},{stock:1.5}]){
    products.set(p.id,{...raw,...patch});
    assert.ok(!(await req("store")).items.some(r=>r.id===p.id));
    await req("store?id="+p.id,null,"",404);
    await assert.rejects(post("store",x.c,buy),{status:404});
    if(patch.price===0)await req("admin/store",{action:"approve",id:p.id},admin,409);
  }
  products.set(p.id,raw);
  for(const requestId of [undefined,"   ",123,"x".repeat(101)]){
    const res=await req("store",{...buy,requestId},x.c,400);
    assert.equal(res.error,"주문 요청 식별자(requestId)가 필요합니다.");
  }
  await req("store",{...buy,price:0},x.c,409);
  const receipt=await req("store",buy,x.c);
  assert.equal(receipt.total,46000);
  assert.equal((await req("store",buy,x.c)).id,receipt.id);
  await req("store",buy,y.c,409);
  const alerts=async c=>(await req("notifications",null,c)).notifications.filter(n=>n.type==="order");
  assert.equal((await alerts(a.c)).length,1);
  assert.equal((await alerts(b.c)).length,0);
  assert.equal((await req("admin/store",null,admin)).orders[0].notification,"sent");
  assert.equal((await req("partner/store",null,b.c)).orders.length,0);
  const stats=(await req("admin/overview",null,admin)).storeStats;
  assert.deepEqual(stats,{orders:1,sent:1});
  await req("notifications/read",{id:(await alerts(a.c))[0].id},a.c);
  assert.equal((await req("admin/store",null,admin)).orders[0].notification,"read");
  const current=(await desk()).find(r=>r.id===p.id);
  assert.notEqual(current.revision,item.revision);
  await req("partner/store",{...draft,id:p.id,revision:item.revision},a.c,409);
  await req("partner/store",{...draft,id:p.id,revision:current.revision,originalStock:3},a.c,409);
  const decline={action:"respond",id:receipt.id,status:"declined"};
  await req("partner/store",decline,b.c,403);
  await req("partner/store",decline,a.c);
  assert.equal((await desk())[0].stock,3);
  await req("store",{action:"ask",text:"포장 가능한가요?",id:p.id},x.c);
  assert.equal((await req("store?id="+p.id,null,y.c)).questions.length,0);
  const question=(await req("partner/store",null,a.c)).questions[0];
  await req("partner/store",{action:"answer",id:question.id,answer:"가능합니다."},a.c);
  assert.equal((await req("store?id="+p.id,null,x.c)).questions[0].answer,"가능합니다.");
  await req("partner/store",{...draft,id:q.id},a.c,409);
  await req("partner/store",{...draft,id:q.id,revision:list.find(r=>r.id===q.id).revision,title:"백자 세트"},a.c);
  await req("store?id="+q.id,null,"",404);
  await req("partner/store",{action:"hide",id:q.id},a.c);
  await req("admin/store",{action:"approve",id:q.id},admin,409);
  await req("profile",{alertSettings:{order:false}},a.c);
  const muted=await req("store",{...buy,revision:(await desk()).find(r=>r.id===p.id).revision,requestId:"request-2"},x.c);
  assert.equal(muted.notification,"muted");
  assert.equal((await alerts(a.c)).length,1);
  await req("partner/store",{action:"respond",id:muted.id,status:"accepted"},a.c);
  assert.equal((await req("store",null,x.c)).orders.find(o=>o.id===muted.id).status,"accepted");
  await req("partner/store",{action:"soldout",id:p.id},a.c);
  assert.equal((await desk())[0].stock,0);
  await req("admin/store",{action:"hide",id:p.id},admin);
  await req("store?id="+p.id,null,"",404);
  await req("partner/store",{action:"delete",id:p.id},a.c);
  assert.equal((await desk()).length,1);
  // 문을 닫은 가게는 새 상품을 올리거나 공개할 수 없지만, 있던 상품을 고치고 내릴 수는 있다.
  const kept=(await desk())[0],now=(await req("admin/overview",null,admin)).managed.find(x=>x.id===place);
  await req("admin/quality",{id:place,name:now.name,description:now.description,address:now.address,operation:"휴업",reason:"시험"},admin);
  // 1분에 받는 쓰기 횟수와 겹치지 않게 처리 함수를 바로 부른다.
  await assert.rejects(post("partner/store",a.c,{...draft,title:"새 상품"}),{status:403});
  await post("partner/store",a.c,{...draft,id:kept.id,revision:kept.revision,title:"고친 상품"});
  await assert.rejects(post("admin/store",admin,{action:"approve",id:kept.id}),{status:409});
  for(const action of ["soldout","hide","delete"])await post("partner/store",a.c,{action,id:kept.id});
});
test("schema, specification, order constraints and migration",()=>{
  const read=f=>readFileSync(f,"utf8");
  const sql=read("database/history/nadeuri_v4.7.7_schema.sql"),spec=read("database/history/nadeuri_v4.7.7_table_spec.md");
  const tables=[...sql.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\) ENGINE/g)];
  assert.equal(tables.length,40);
  let total=0;
  for(const [,name,body] of tables){
    const fields=[...body.matchAll(/^  `(\w+)` /gm)].map(m=>m[1]);
    total+=fields.length;
    const section=spec.split(" · `"+name+"`\n")[1].split("\n## ")[0];
    assert.deepEqual([...section.matchAll(/^\|`(\w+)`\|/gm)].map(m=>m[1]),fields);
  }
  assert.equal(total,312);
  assert.match(sql,/`subcategory` VARCHAR\(50\) NULL/);
  const upgrade=read("database/history/migrations/migrate_v4.7.4_to_v4.7.5.sql");
  for(const source of [sql,upgrade]){
    assert.match(source,/content_item[^;]+extra_detail.? JSON NULL/s);
    assert.equal(source.match(/notification_type IN \([^)]*'order'/g).length,2);
    assert.match(source,/CREATE TABLE .store_order./);
  }
});

test("store write limits reject the 16th request before body parsing on all three paths",async()=>{
  const {route}=await import("../apps/api/src/routes.js");
  const req={method:"POST",headers:{},socket:{remoteAddress:"192.0.2.1"}};
  const body=()=>assert.fail("unexpected body read");
  for(const path of ["store","admin/store","partner/store"]){
    const url=new URL("http://localhost/api/"+path);
    for(let i=0;i<15;i++)await assert.rejects(route(req,url,body),{status:path==="store"?401:403});
    await assert.rejects(route(req,url,body),{status:429});
  }
});
