// v4.9.15 액티비티 메뉴, 이전 이름 읽기, 메뉴별 태그 순위와 한 줄 보기.
import "./fixture-env.js";
import {nodes,words} from "./planner-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {tree,canonical,classify,groupOf,parentOf,listingCategory,matchesCategory,optionsFor,correctionsFor,bookableKinds,partnerOptions,SUB_ICON} from "../apps/web/src/shared/categories.js";
import {rankTags,TOP_TAGS} from "../apps/web/src/features/search/tagOrder.js";
import {tagSections} from "../apps/web/src/features/search/model.js";
import {TagStrip} from "../apps/web/src/features/search/tagStrip.js";
import {experienceTags} from "../apps/web/src/features/courseDay.js";
import {courseConfig} from "../apps/web/src/features/courseConfig.js";
import {search} from "../apps/api/src/modules/search/index.js";
import {catalogue,metadata} from "../apps/api/src/modules/content/index.js";
import {save,publish,drafts} from "../apps/api/src/modules/partners/listings.js";
import {reviseInfo} from "../apps/api/src/modules/content/quality.js";
import {configure,offerFor,slots,withPrice} from "../apps/api/src/modules/reservation/index.js";
import {icon} from "../apps/web/src/shared/ui.js";
test("액티비티는 네 분류이고 이전 이름은 새 이름으로 읽는다",()=>{
  assert.deepEqual(tree.액티비티,["공방","전통주/양조장","전통놀이","축제/공연"]);
  assert.deepEqual(["공방/주조","공방 체험","공연·축제"].map(canonical),["액티비티","공방","축제/공연"]);
  // DB에서 온 행. 관광지로 저장된 축제는 액티비티에, 세부 분류가 빈 행은 원래 메뉴에 남는다.
  const row=(category,subcategory)=>({category,subcategory,normalized:true});
  for(const [p,group,child] of [[row("공방/주조","공방 체험"),"액티비티","공방"],[row("공방/주조",null),"액티비티",null],
    [row("관광지","공연·축제"),"액티비티","축제/공연"],[row("관광지",null),"관광지",null],[row("관광지","사찰"),"관광지","사찰"]])
    assert.deepEqual([groupOf(p),classify(p)],[group,child]);
  assert.deepEqual(tree.액티비티.map(k=>listingCategory("액티비티",k)),["공방","전통주","전통놀이","축제/공연"]);
  for(const k of ["전통놀이","축제/공연"]){assert.equal(parentOf(k),"액티비티");assert.ok(optionsFor(k).includes(k));}
  assert.ok(matchesCategory({group:"액티비티",category:"액티비티",subcategory:null,normalized:true},"공방"));
  assert.ok(!matchesCategory({group:"액티비티",category:"축제/공연",subcategory:"축제/공연",normalized:true},"공방"));
  assert.ok(icon(SUB_ICON.전통놀이).props.children.length>1);
});
test("축제는 액티비티에서 찾고, 옛 이름으로 찾아도 같은 결과가 나온다",async()=>{
  const ids=async b=>(await search(b)).results.map(p=>p.id).sort(),all=await catalogue();
  const show=all.find(p=>p.id==="demo-t3");
  assert.deepEqual([show.group,show.category,show.subcategory,show.originalCategory],["액티비티","축제/공연","축제/공연","즐길거리"]);
  assert.ok(!(await ids({category:"관광지",manual:true})).includes("demo-t3"));
  for(const [old,now] of [["공방/주조","액티비티"],["공연·축제","축제/공연"],["공방 체험","공방"]]){
    assert.ok((await ids({category:now,manual:true})).length);
    assert.deepEqual(await ids({category:old,manual:true}),await ids({category:now,manual:true}));
    assert.deepEqual(await ids({q:old}),await ids({q:now}));
  }
  assert.deepEqual(await ids({category:"전통놀이",manual:true}),[]);
  assert.ok(!(await metadata()).tagRegistry.groups.some(g=>g.name==="공방/주조"));
});
test("사업자가 전통놀이를 등록하고 관리자가 관광지를 축제로 옮긴다",async()=>{
  const body={address:"서울특별시 종로구",description:"확인용 장소입니다.",submit:true},reviewer={id:"r4915"};
  const add=(id,b)=>{const p=save({id},{...body,...b});publish(reviewer,{owner:id,review:p.reviewId,approve:true});return p.id;};
  const at=async id=>{const p=(await catalogue()).find(x=>x.id===id);return [p.group,p.category,p.subcategory];};
  const play=add("play4915",{name:"윷놀이 마당",category:"전통놀이",subcategory:"전통놀이"});
  assert.deepEqual(await at(play),["액티비티","전통놀이","전통놀이"]);
  assert.deepEqual((await search({q:"전통놀이"})).results.map(p=>p.id),[play]);
  const spot=add("spot4915",{name:"푸른 마당",category:"관광지",subcategory:"문화시설"});
  const move=async child=>reviseInfo(reviewer,(await catalogue()).find(x=>x.id===spot),{reason:"분류 정정",subcategory:child});
  await move("축제/공연");assert.deepEqual(await at(spot),["액티비티","축제/공연","축제/공연"]);
  await move("문화시설");assert.deepEqual(await at(spot),["관광지","관광지","문화시설"]);
  assert.ok(!correctionsFor("공방").includes("축제/공연"));assert.ok(!correctionsFor("숙소").includes("전통놀이"));
});
test("전통놀이는 예약 필수로 등록하고 실제 예약까지 열린다",async()=>{
  const u={id:"book4915"},p=save(u,{name:"팽이 마당",category:"전통놀이",subcategory:"전통놀이",address:"서울특별시 종로구",description:"확인용 장소입니다.",submit:true,info:{"방문 안내":"예약 필수"}});
  publish({id:"r4915"},{owner:u.id,review:p.reviewId,approve:true});
  const place=async()=>(await catalogue()).find(x=>x.id===p.id);
  assert.equal((await place()).visit,"예약");assert.equal(offerFor(await place()),null);
  await configure(p.id,{type:"person",capacity:8,unitPrice:10000,minMinutes:30,maxMinutes:40,prepMinutes:10,start:"09:00",end:"18:00",times:["10:00","14:00"]},{id:u.id});
  const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  assert.deepEqual((await slots(p.id,day)).map(x=>[x.time,x.remaining]),[["10:00",8],["14:00",8]]);
  const priced=withPrice(await place());assert.deepEqual([priced.price,priced.experienceMinutes],[10000,40]);
  assert.ok(bookableKinds.includes(priced.category));
});
test("축제/공연은 사업자가 등록할 수 없다",()=>{
  assert.deepEqual(partnerOptions("액티비티"),["공방","전통주/양조장","전통놀이"]);
  for(const [category,subcategory] of [["축제/공연","축제/공연"],["액티비티","축제/공연"],["액티비티","공연·축제"],["관광지","축제/공연"]])
    assert.throws(()=>save({id:"fest4915"},{name:"가을 축제",category,subcategory,address:"서울",description:"확인용"}),/관리자가 등록|세부 분류/);
  // 세부 분류를 비우면 이름과 태그로 정한다. 그 결과가 축제/공연이어도 막고, 직접 고르면 등록된다.
  const spot={category:"관광지",address:"서울특별시 종로구",description:"확인용",submit:true};
  for(const b of [{name:"검증용 등불 축제"},{name:"검증용 등불 축제",submit:false},{name:"작은 공연 마당"}])
    assert.throws(()=>save({id:"fest4915b"},{...spot,...b}),/관리자가 등록/);
  assert.equal(drafts.has("fest4915b"),false);
  assert.equal(save({id:"fest4915b"},{...spot,name:"작은 공연 마당",subcategory:"문화시설"}).subcategory,"문화시설");
  assert.equal(save({id:"fest4915c"},{...spot,name:"푸른 마당"}).subcategory,"일반 관광지");
});
test("같은 체험 1회는 공방과 양조장에만 적용한다",()=>{
  const p=subcategory=>({group:"액티비티",subcategory,tags:["도자기"]});
  assert.deepEqual(["공방","전통주/양조장","전통놀이","축제/공연"].map(k=>experienceTags(p(k),courseConfig).length),[1,1,0,0]);
});
const tag=(id,name="t"+id)=>({id,name,groups:[],aliases:[],translations:{}});
test("메뉴별 태그: 30개까지, 많은 메뉴에서만 3곳 미만을 빼고 인기순 다음은 장소 수 순이다",()=>{
  const all=Array.from({length:60},(_,i)=>tag(i+1)),counts=n=>new Map(all.slice(0,n).map(t=>[t.name,t.id]));
  const top=rankTags(all,counts(60),[1,5]);
  assert.equal(top.length,TOP_TAGS);assert.deepEqual(top.slice(0,3).map(t=>t.id),[5,60,59],"1곳뿐인 태그는 인기여도 뺀다");
  assert.deepEqual(rankTags(all,counts(4),[]).map(t=>t.id),[4,3,2,1],"태그가 적은 메뉴는 그대로 둔다");
  const items=[{id:"a",group:"관광지",tags:["t1","t2"]},{id:"b",group:"숙소",tags:["t2"]},{id:"c",group:"스토어",tags:["t3"]}];
  const names=c=>tagSections({tags:all},items,c).map(x=>[x.name,x.tags.map(t=>t.name)]);
  assert.deepEqual(names("전체"),[["관광지",["t1","t2"]],["숙소",["t2"]]]);assert.deepEqual(names("숙소"),[["숙소",["t2"]]]);
  assert.deepEqual(names("전통놀이"),[]);
});
test("태그 줄: 둘째 줄로 넘어가면 줄이고, 고른 태그는 모두 남기며, 펼치면 메뉴별로 나눈다",()=>{
  const tags=Array.from({length:30},(_,i)=>tag(i+1)),extra=tag(99,"드문 태그");
  const make=(selected,sections=[{name:"관광지",tags}])=>{
    const w=new TagStrip({registry:{tags:[...tags,extra],groups:[]},sections,selected,change(){}});
    // 한 줄에 8개가 들어가는 화면.
    const lay=()=>{w.list={children:nodes(w.render()).filter(n=>n.props["data-tag"]).map((n,i)=>({offsetTop:Math.floor(i/8)*40}))};};
    w.box={clientWidth:800};w.setState=p=>{Object.assign(w.state,p);lay();};lay();
    let turns=0;while(w.fit())assert.ok(++turns<9);
    return w;
  };
  const chips=w=>nodes(w.render()).filter(n=>n.props["data-tag"]).map(n=>n.props["data-tag"]);
  assert.equal(chips(make([])).length,8);assert.match(words(make([]).render()),/태그 더보기/);
  // 폭과 태그가 그대로여도 글꼴이 바뀌면 다시 잰다.
  const slim=make([]);
  globalThis.document.fonts={ready:{then(){}},addEventListener:(type,f)=>{slim.loaded=[type,f];},removeEventListener:(type,f)=>{slim.gone=[type,f];}};
  slim.componentDidMount();
  slim.setState=x=>{Object.assign(slim.state,x);slim.list={children:chips(slim).map((_,i)=>({offsetTop:Math.floor(i/12)*40}))};};
  slim.list={children:chips(slim).map(()=>({offsetTop:0}))};
  slim.loaded[1]();while(slim.fit());
  assert.equal(slim.loaded[0],"loadingdone");assert.equal(chips(slim).length,12);
  slim.componentWillUnmount();assert.deepEqual(slim.gone,slim.loaded);delete globalThis.document.fonts;
  const picked=tags.slice(0,12).map(t=>t.name);
  assert.deepEqual(chips(make(picked)),tags.slice(0,12).map(t=>t.id));
  const w=make(["드문 태그"],[{name:"관광지",tags:tags.slice(0,20)},{name:"숙소",tags:tags.slice(10)}]);
  w.state.more=true;
  assert.deepEqual(nodes(w.render()).filter(n=>n.type==="h3").map(words),["관광지","숙소"]);
  assert.equal(chips(w)[0],99,"순위 밖의 고른 태그도 끌 수 있다");assert.equal(chips(w).length,41);
  w.state.q="드문";assert.deepEqual(chips(w),[99],"빠진 태그는 이름으로 찾는다");
});
test("여러 메뉴에 있는 태그는 누른 자리만 켜지고, 나머지는 제자리에서 눌리지 않는다",()=>{
  const both=tag(1,"휴식"),sections=[{name:"관광지",tags:[both,tag(2)]},{name:"숙소",tags:[tag(3),both]},{name:"음식",tags:[both]}];
  const w=new TagStrip({registry:{tags:[both,tag(2),tag(3)],groups:[]},sections,selected:[],change(tags){w.props={...w.props,selected:tags};}});
  w.setState=p=>Object.assign(w.state,p);w.state.more=true;
  const pills=()=>nodes(w.render()).filter(n=>n.props["data-tag"]),rest=()=>pills().filter(n=>n.props["data-tag"]===1);
  const look=()=>rest().map(n=>n.props.disabled?"꺼짐":n.props["aria-pressed"]?"켜짐":"보통"),order=()=>pills().map(n=>n.props["data-tag"]);
  const before=order();assert.deepEqual(look(),["보통","보통","보통"]);
  rest()[1].props.onClick();
  assert.deepEqual(w.props.selected,["휴식"]);assert.deepEqual(look(),["꺼짐","켜짐","꺼짐"]);
  assert.deepEqual(order(),before,"자리는 그대로다");
  assert.ok(pills().filter(n=>n.props["data-tag"]!==1).every(n=>!n.props.disabled),"다른 태그는 그대로 누를 수 있다");
  assert.ok(rest()[0].props.title);assert.equal(rest()[0].props["aria-pressed"],false);
  rest()[1].props.onClick();
  assert.deepEqual(w.props.selected,[]);assert.deepEqual(look(),["보통","보통","보통"]);
  // 다른 화면에서 고르고 왔으면 누른 자리가 없다. 처음 나오는 메뉴에서 켠다.
  w.state.at={};w.props={...w.props,selected:["휴식"]};assert.deepEqual(look(),["켜짐","꺼짐","꺼짐"]);
});
test("화면 코드와 사전에 옛 메뉴 이름이 남지 않는다",()=>{
  for(const root of ["apps/web/src","apps/partner","apps/admin"])
    for(const f of readdirSync(root,{recursive:true}).filter(f=>/\.(js|json)$/.test(f)&&!/shared.categories\.js$/.test(f)))
      assert.doesNotMatch(readFileSync(root+"/"+f,"utf8"),/공방\/주조|공방 체험|공연·축제|공방·체험/,f);
});
test("주소로 연 찜, 최근 본, 취향 설정 화면이 홈으로 바뀌지 않는다",async()=>{
  const {openFromAddress}=await import("../apps/web/src/app/history.js"),had=[globalThis.location,globalThis.history];
  try{
    globalThis.history={state:null};
    for(const page of ["favorites","recent","preferences","explore","planner"]){
      globalThis.location={hash:"#"+page,pathname:"/"};const went=[];
      openFromAddress({go:(...a)=>went.push(a),remember(){went.push("홈");}});
      assert.deepEqual(went,[[page,false]]);
    }
  }finally{[globalThis.location,globalThis.history]=had;}
});
