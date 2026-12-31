import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const read=f=>readFileSync(f,"utf8");
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(""):x?.props?text(x.props.children):String(x??"");
let root;
const ctx=vm.createContext({console});
vm.runInContext(read("apps/web/public/vendor/react.production.min.js"),ctx);
Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>root=x},window:globalThis,sessionStorage:{getItem:()=>null},scrollTo(){},document:{getElementById:()=>null}});
const attach=app=>{
  app.setState=(patch,cb)=>{Object.assign(app.state,patch);cb?.();};
  return app;
};
test("existing office tabs and both store desks render, edit and submit",async()=>{
  const {ShopDesk}=await import("../apps/web/src/features/shopDesk.js");
  for(const area of ["partner","admin"]){
    function url(file){
      const source=read(file).replace(/"\/src\/([^"]+)"/g,(_,s)=>JSON.stringify(new URL("../apps/web/src/"+s,import.meta.url).href))
        .replace(/"\.\/(\w+\.js)"/g,(_,s)=>JSON.stringify(url((s==="console.js"?"shared/":"apps/"+area+"/")+s)));
      return "data:text/javascript;base64,"+Buffer.from(source).toString("base64");
    }
    await import(url("apps/"+area+"/main.js"));
    const app=attach(new root.type({}));
    Object.assign(app.state,{tags:{tags:[]},items:[]});
    const data={members:[],entries:[],managed:[],reviews:[],records:[],tickets:[],audit:[],biz:{}};
    for(const [i,label] of app.menu.entries()){
      app.go(i);
      assert.equal(app.state.tab,i);
      const page=app.page(data,i);
      if(label==="스토어 상품 관리"){
        assert.equal(page.type,ShopDesk);
        const desk=attach(new page.type(page.props));
        desk.state.data={items:[{title:"잔",included:[],excluded:[],images:[],state:"pending",stock:1,price:5}],place:"공방",orders:[],questions:[]};
        let body;
        desk.send=x=>body=x;
        const click=s=>nodes(desk.render()).find(x=>x.type==="button"&&text(x)===s).props.onClick();
        if(area==="admin"){click("승인");assert.equal(body.action,"approve");}
        else{
          click("수정");
          assert.equal(desk.state.draft.title,"잔");
          click("취소");
          click("상품 등록");
          desk.state.draft={description:"찻잔",included:"잔, 상자",stock:"1",price:"5"};
          nodes(desk.render()).find(x=>x.type==="form").props.onSubmit({preventDefault(){}});
          assert.deepEqual(body.included,["잔","상자"]);
          assert.equal(body.price,5);
        }
      }else if(!["고객 분석","정부지원사업","AI 시스템"].includes(label))assert.ok(page,label);
    }
  }
});
test("store grid, filters, slider, seller link, recommendations and order confirmation",async()=>{
  const {Store}=await import("../apps/web/src/features/store.js");
  let open,select,posted;
  const store=attach(new Store({user:{id:"user"},select:id=>select=id,open:id=>open=id}));
  const item={id:"a",title:"찻잔",price:300,stock:4,category:"다기",company:"공방",images:["one","two"],description:"설명"};
  const items=[item,{...item,id:"b",title:"접시",price:100}];
  store.state.data={items,orders:[]};
  const find=fn=>nodes(store.render()).find(fn);
  const click=s=>find(x=>x.type==="button"&&text(x).endsWith(s)).props.onClick();
  find(x=>x.type==="select").props.onChange({target:{value:"asc"}});
  const tile=()=>find(x=>x.props.className==="shopTile");
  tile().props.onClick();assert.equal(select,"b");
  find(x=>x.type==="input").props.onChange({target:{value:"찻잔"}});
  tile().props.onClick();assert.equal(select,"a");
  store.props={...store.props,id:"a"};
  const detail={item,place:{id:"place"},seller:{items},reviews:[],questions:[],related:[items[1]]};
  const original=fetch;
  try{
    globalThis.fetch=async(path,opts)=>{
      assert.equal(path,"/api/store?id=a");
      return Response.json(detail);
    };
    await store.load();
    assert.equal(nodes(store.render()).filter(x=>x.props.className==="shopTile").length,1);
    assert.doesNotMatch(text(store.render()),/관련 상품/);
    assert.match(text(store.render()),/상세정보 더보기/);
    click("›");assert.equal(store.state.index,1);
    find(x=>x.props.className==="shopSeller").props.onClick();
    click("사업장 소개 보기");assert.equal(open,"place");
    nodes(store.render()).filter(x=>x.props.className==="shopTile").at(-1).props.onClick();assert.equal(select,"b");
    click("구매하기");
    globalThis.fetch=async(path,opts)=>{
      if(opts.body){posted=JSON.parse(opts.body);return Response.json({total:300});}
      return Response.json(detail);
    };
    const quantity=find(x=>x.props.type==="number");
    quantity.props.onChange({target:{value:""}});
    assert.doesNotMatch(text(store.render()),/0원 · 주문 요청/);
    assert.ok(find(x=>x.type==="button"&&text(x)==="주문 요청").props.disabled);
    quantity.props.onChange({target:{value:"1"}});
    await click("주문 요청");
    assert.equal(posted.action,"order");assert.equal(posted.id,"a");
    assert.equal(posted.quantity,1);assert.match(text(store.render()),/주문 요청 완료/);
    click("구매하기");
    item.stock=0;
    item.images=["one"];
    item.description="가".repeat(150);
    detail.related.push({...item,id:"c"});
    await store.load(false);
    assert.equal(store.state.checkout,false);
    assert.match(text(store.render()),/품절/);
    assert.match(text(store.render()),/관련 상품/);
    assert.doesNotMatch(text(store.render()),/상세정보 더보기/);
    item.description+="나";
    await store.load(false);
    assert.match(text(store.render()),/상세정보 더보기/);
  }finally{globalThis.fetch=original;}
});

test("product hash decoding supports encoded IDs and malformed links",async()=>{
  const {decodeProductId}=await import("../apps/web/src/features/store.js");
  const id="공방/한정 #1%20";
  assert.equal(decodeProductId(encodeURIComponent(id)),id);
  assert.equal(decodeProductId("%zz"),null);
  assert.equal(read("apps/web/src/app/history.js").split("showProduct(decodeProductId(").length,3);
});

test("entry refreshes only on id/revision, maps aliases, caps additional photos and blocks oversized submissions",async()=>{
  const source=read("apps/partner/entry.js").replace(/"\/src\/([^"]+)"/g,(_,s)=>JSON.stringify(new URL("../apps/web/src/"+s,import.meta.url).href));
  const {Entry}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
  let posted;
  const tags=[{name:"공예",aliases:["옛이름"]}],entry={id:"a",revision:1,name:"원본",address:"서울 종로구",description:"공방 소개",tags:["옛이름"]};
  const app=attach(new Entry({entry,tags,save:v=>posted=v}));
  const update=e=>{const prev=app.props;app.props={...prev,entry:e};app.componentDidUpdate(prev);};
  app.state.name="편집 중";
  update({...entry});
  assert.equal(app.state.name,"편집 중");
  update({...entry,name:"새 원본",revision:2});
  assert.equal(app.state.name,"새 원본");
  assert.deepEqual(app.state.tags,["공예"]);
  update({...entry,id:"b",revision:2});
  assert.equal(app.state.name,"원본");
  app.state.tab=1;
  assert.deepEqual(nodes(app.render()).filter(x=>x.props.list).map(x=>x.props.max),[1,20]);
  app.state.photos=Array(20).fill("x".repeat(1000000));
  app.save(true);
  assert.equal(posted,undefined);
  assert.match(text(app.render()),/사진 수나 용량/);
  app.state.photos=[];
  app.save(true);
  assert.equal(posted.submit,true);
  assert.equal(posted.id,"b");
});

test("product form whitelists writable data and upload handles twenty images",async()=>{
  const {ShopDesk}=await import("../apps/web/src/features/shopDesk.js");
  const {Upload}=await import("../apps/web/src/shared/photos.js");
  const desk=attach(new ShopDesk({}));
  const d={id:"a",placeId:"p",originalStock:1,revision:"r",title:"부채",description:"부채 소개",price:"1",stock:"2",images:[],state:"public",likes:2,liked:true,sellerId:"z",company:"공방",image:"photo",place:"서울",popularity:7};
  let posted;
  desk.send=v=>posted=v;
  const form=desk.form(d);
  form.props.onSubmit({preventDefault(){}});
  for(const key of ["state","likes","liked","sellerId","company","image","place","popularity"])assert.ok(!(key in posted));
  for(const key of ["id","revision","originalStock","placeId","title"])assert.equal(posted[key],d[key]);
  const props=nodes(form).find(x=>x.type===Upload).props;
  assert.equal(props.max,20);
  const oldCanvas=document.createElement,oldBitmap=globalThis.createImageBitmap;
  try{
    document.createElement=()=>({getContext:()=>({drawImage(){}}),toDataURL:()=>"photo"});
    globalThis.createImageBitmap=async()=>({width:5,height:5,close(){}});
    const upload=attach(new Upload(props));
    await nodes(upload.render()).find(x=>x.props.type==="file").props.onChange({target:{files:Array(20).fill({type:"image/jpeg",size:120})}});
    assert.equal(desk.state.draft.images.length,20);
  }finally{document.createElement=oldCanvas;globalThis.createImageBitmap=oldBitmap;}
});

test("place and store galleries show five tiles, open +15 and navigate through all twenty",async()=>{
  const {Gallery}=await import("../apps/web/src/features/gallery.js");
  const {Store}=await import("../apps/web/src/features/store.js");
  const images=Array.from({length:20},(_,i)=>"photo"+i);
  const item={id:"abc",images,title:"잔",stock:1,price:10};
  const store=attach(new Store({id:item.id}));
  store.state.question="";store.state.data={item,seller:{items:[item]},place:{},reviews:[],related:[],questions:[]};
  const props=nodes(store.render()).find(x=>x.type===Gallery).props;
  const old=ReactDOM.createPortal;
  ReactDOM.createPortal=x=>x;
  try{
    for(const input of [{place:{gallery:images}},props]){
      const g=new Gallery(input);
      g.setState=p=>Object.assign(g.state,typeof p==="function"?p(g.state):p);
      const tiles=nodes(g.render()).filter(x=>x.props.className==="tile");
      assert.equal(tiles.length,5);
      assert.equal(text(nodes(tiles[4]).find(x=>x.props.className==="photoMore")),"+15");
      tiles[4].props.onClick({currentTarget:{focus(){}}});
      assert.equal(g.state.i,4);
      assert.match(text(g.render()),/5 \/ 20/);
      g.move(15);assert.equal(g.state.i,19);
      g.move(1);assert.equal(g.state.i,0);
      g.close();assert.equal(g.state.i,null);
    }
    assert.equal(store.state.index,4);
  }finally{ReactDOM.createPortal=old;}
});
