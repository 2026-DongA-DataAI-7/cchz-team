import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {save,published} from "../apps/api/src/modules/partners/listings.js";
import {management} from "../apps/api/src/modules/content/index.js";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
globalThis.React=ctx.React;
const source=readFileSync("apps/partner/entry.js","utf8").replace(/"\/src\/([^"]+)"/g,(_,s)=>JSON.stringify(new URL("../apps/web/src/"+s,import.meta.url).href));
const {Entry}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const {PriceInput,priceDigits,parseHours,hoursText,MultiChoice}=await import("../apps/web/src/features/listingInputs.js");
const {LocationEditor,KakaoMap}=await import("../apps/web/src/features/map.js");
function mount(C,props){
  const c=new C(props);
  c.setState=patch=>Object.assign(c.state,patch);
  return c;
}
function nodes(x){
  if(Array.isArray(x))return x.flatMap(nodes);
  return x?.props?[x,...nodes(x.props.children)]:[];
}
const button=(x,name)=>nodes(x).find(n=>n.type==="button"&&n.props.children===name);
test("partner tabs add separate on-site and store items",()=>{
  for(const [category,type] of Object.entries({음식:"메뉴",공방:"체험",전통주:"체험",숙소:"객실",관광지:"행사"})){
    const c=mount(Entry,{entry:{category},tags:[]});
    button(c.render(),type==="체험"?"체험 프로그램":type).props.onClick();
    button(c.render(),type+" 추가").props.onClick();
    button(c.render(),"스토어 상품").props.onClick();
    button(c.render(),"상품 추가").props.onClick();
    assert.deepEqual(c.state.products.map(x=>x.type),[type,"상품"]);
    assert.equal(nodes(c.render()).filter(n=>n.type==="fieldset").length,1);
  }
});
test("map callback fills both fields and cancels stale matches",()=>{
  let result;
  const c=mount(LocationEditor,{onChange:p=>result=p});
  c.setState({mapKey:"stub",matches:[{lat:35,lng:127}]});
  const pick=nodes(c.render()).find(n=>n.type===KakaoMap).props.onPick;
  pick({lat:0,lng:0});assert.equal(result,undefined);
  pick({lat:35.123,lng:127.456});assert.deepEqual(result,{lat:35.123,lng:127.456});
  assert.equal(c.state.matches.length,0);
});
test("won format, pasting and server price conversion",()=>{
  assert.equal(priceDigits("35,000 원"),"35000");
  for(const x of ["-1","2.5","1e5","1000000001"])assert.equal(priceDigits(x),null);
  const c=mount(PriceInput,{value:"35000",label:"가격"});
  assert.equal(nodes(c.render()).find(n=>n.type==="input").props.value,"35,000");
  assert.equal(save({id:"price479"},{name:"테스트",address:"서울 종로구",region:"서울",description:"테스트 장소",category:"음식",displayPrice:"35000"}).displayPrice,35000);
});
test("hours accept midnight, preserve legacy text and reject incomplete ranges",()=>{
  assert.equal(hoursText(parseHours("12:00~24:00")),"12:00 ~ 24:00");
  assert.equal(hoursText(["12:00","24:15"]),null);
  assert.equal(hoursText(["12:00",""]),null);
  let data;
  const c=mount(Entry,{tags:[],entry:{hours:"주말만 운영",info:{제작기법:"손작업"}},save:x=>data=x});
  c.save(false);assert.equal(data.hours,"주말만 운영");assert.equal(data.info.제작기법,"손작업");
});
test("multi-select preserves custom materials",()=>{
  let result;
  const m=MultiChoice({label:"소재",options:["나무","금속"],value:"나무, 재활용 유리",change:x=>result=x});
  button(m,"금속").props.onClick();assert.equal(result,"금속, 나무, 재활용 유리");
});
test("published links survive drafts, foreign store IDs are ignored and visit flags reflect guidance",async()=>{
  const id="local-partner479",u={id:"owner479"};
  const place={id,category:"음식",name:"시험",address:"서울 종로구",region:"서울",description:"테스트 장소",tags:[],active:true,info:{"방문 안내":"예약 필수"},products:[{title:"선물",type:"상품",storeId:"ours"}]};
  published.set(u.id,place);
  const draft=save(u,{...place,products:["선물","다른 상품"].map(title=>({title,type:"상품",storeId:"foreign"}))});
  assert.equal(draft.products[0].storeId,"ours");assert.equal(draft.products[1].storeId,undefined);
  for(const [v,w,r] of [["예약 필수",false,true],["예약 가능",true,true],["상시 방문",true,false]]){
    place.info["방문 안내"]=v;
    const p=(await management()).find(x=>x.id===id);
    assert.deepEqual([p.walkIn,p.reservationVisit],[w,r]);
  }
});
