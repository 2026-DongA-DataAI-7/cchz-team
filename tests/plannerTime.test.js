// 방문 시각 창, 시간순 자리 이동, 순번과 분류 표시.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {open,put,saved,place,nodes,words,settle,reset} from "./planner-env.js";
const {placeByTime}=await import("../apps/web/src/features/planModel.js");
const {columns,clockLabel,TimePick,TimeWheel}=await import("../apps/web/src/features/timePick.js");
const {setLocale}=await import("../apps/web/src/shared/locale.js");
const at=n=>n*60,times=(...list)=>list.map(x=>({time:x,offset:0}));
const mount=(Type,props)=>{const c=new Type(props);c.setState=(v,cb)=>{c.state={...c.state,...v};cb?.();};return c;};
const items=[place("a"),place("b",36.01),place("c",36.02),place("d",36.03),place("h",36.04,{group:"숙소",category:"숙소"})];

test("시각을 바꾼 장소는 시간순에 맞는 앞이나 뒤로 간다",()=>{
  const ids=["a","b","c"],now=times("10:00","11:00","12:00");
  assert.deepEqual(placeByTime(ids,now,"c",at(10.5)),["a","c","b"]);
  assert.deepEqual(placeByTime(ids,now,"a",at(14)),["b","c","a"]);
  assert.deepEqual(placeByTime(ids,now,"c",at(9)),["c","a","b"]);
  assert.deepEqual(placeByTime(ids,now,"b",at(11.5)),ids,"순서가 맞으면 그대로다");
  assert.deepEqual(placeByTime(ids,now,"c",at(11)),ids,"같은 시각이면 먼저 있던 곳이 앞이다");
  assert.deepEqual(ids,["a","b","c"],"받은 목록을 바꾸지 않는다");
});
test("다른 곳끼리 이미 어긋나 있으면 가장 덜 어긋나고 덜 움직이는 자리에 둔다",()=>{
  const ids=["a","b","c"],mixed=times("14:00","10:00","16:00");
  assert.deepEqual(placeByTime(ids,mixed,"c",at(12)),ids,"앞과 뒤가 똑같이 어긋나면 그 자리에 둔다");
  assert.deepEqual(placeByTime(ids,mixed,"c",at(9)),["c","a","b"]);
  assert.deepEqual(placeByTime(ids,mixed,"a",at(12)),["b","a","c"]);
  assert.deepEqual(placeByTime(["a","b","c","d"],times("14:00","10:00","11:00","16:00"),"d",at(12)),["a","b","c","d"],"뒤의 이른 시각 둘을 지나치지 않는다");
  assert.deepEqual(placeByTime(["a","b","c","d"],times("09:00","14:00","10:00","16:00"),"d",at(8)),["d","a","b","c"]);
  const night=[...times("14:00","10:00"),{time:"15:00",offset:0,role:"stay"}];
  assert.deepEqual(placeByTime(["a","b","h"],night,"a",at(20)),["b","a","h"],"숙소 뒤로는 가지 않는다");
});
test("그날 묵는 숙소는 맨 뒤에 남고 자정을 넘긴 곳은 뒤로 본다",()=>{
  const night=[...times("10:00","11:00"),{time:"15:00",offset:0,role:"stay"}];
  assert.deepEqual(placeByTime(["a","b","h"],night,"a",at(20)),["b","a","h"]);
  assert.deepEqual(placeByTime(["a","b","h"],night,"h",at(9)),["a","b","h"]);
  assert.deepEqual(placeByTime(["a","b","c"],[...times("10:00","23:00"),{time:"00:30",offset:1}],"a",at(23.5)),["b","a","c"]);
});
test("일정 화면: 옮긴 순서와 시각을 함께 저장하고, 순서가 바뀔 때만 알린다",async()=>{
  reset();put({length:"당일치기",days:[["a","b","c"]],departure:"10:00"});
  const p=open({items});
  p.setTime("a","14:00");await settle();
  assert.deepEqual(saved().days,[["b","c","a"]]);assert.equal(saved().stopSettings[0].a.time,"14:00");
  assert.deepEqual(p.times().map(x=>x.time).slice(0,1),["10:00"],"나머지는 출발 시각부터 다시 계산한다");
  assert.match(p.state.message,/순서를 옮겼어요/);
  p.setTime("a","15:00");await settle();
  assert.deepEqual(saved().days,[["b","c","a"]]);assert.equal(p.state.message,"");
  p.setTime("a","");await settle();
  assert.equal(saved().stopSettings[0].a.time,"");assert.deepEqual(saved().days,[["b","c","a"]]);
});
test("일정 화면: 직접 정한 시각과 확정 예약은 지키고 다른 날은 건드리지 않는다",async()=>{
  reset();put({length:"1박 2일",days:[["a","b","c","d"],["a","b"]],departure:"10:00",stopSettings:[{c:{time:"15:00"}},{b:{time:"16:00"}}]});
  const p=open({items});
  p.setState({records:[{date:"2030-01-07",placeId:"d",time:"17:00",status:"confirmed"}]});
  p.setTime("a","16:00");await settle();
  assert.deepEqual(saved().days,[["b","c","a","d"],["a","b"]]);
  const row=p.times();
  assert.equal(row[1].time,"15:00");assert.equal(row[3].time,"17:00");
  assert.equal(saved().stopSettings[0].c.time,"15:00");assert.equal(saved().stopSettings[1].b.time,"16:00");
  p.setTime("a","18:00");await settle();
  assert.deepEqual(saved().days[0],["b","c","d","a"]);assert.equal(p.times()[2].time,"17:00");
  // 체류시간을 바꿔도 뒤에 정한 시각은 남는다.
  p.updateStop("b",{minutes:30});await settle();
  assert.equal(saved().stopSettings[0].c.time,"15:00");
});
test("일정 화면: 숙박하는 날 숙소보다 늦은 시각을 골라도 숙소가 마지막이다",async()=>{
  reset();put({length:"1박 2일",days:[["a","b","h"],[]],departure:"10:00"});
  const p=open({items});
  p.setTime("a","20:00");await settle();
  assert.deepEqual(saved().days[0],["b","a","h"]);
});
test("시각 창: 분을 고르거나 시를 두 번 누르면 닫히고, 닫힐 때 한 번만 알린다",()=>{
  const sent=[],p=mount(TimePick,{value:"11:35",label:"방문 시간",change:v=>sent.push(v)});let hidden=0;
  p.unwatch=()=>{};p.pop={matches:()=>true,hidePopover(){hidden++;p.toggled({newState:"closed"});}};
  const cell=(col,text)=>nodes(nodes(p.render()).filter(x=>x.props.className==="timeCol")[col]).find(x=>x.type==="button"&&words(x)===text).props;
  p.state.draft="11:35";
  cell(1,"02").onClick();assert.equal(hidden,0);assert.equal(p.state.draft,"02:35");
  cell(0,"오후").onClick();assert.equal(hidden,0);assert.equal(p.state.draft,"14:35");assert.deepEqual(sent,[]);
  cell(2,"30").onClick();assert.equal(hidden,1);assert.deepEqual(sent,["14:30"]);
  p.state.draft="11:35";cell(1,"04").onClick();cell(1,"04").onDoubleClick();
  assert.equal(hidden,2);assert.deepEqual(sent,["14:30","04:35"]);
  assert.equal(cell(0,"오전").onDoubleClick,undefined);
  p.state.draft="09:00";p.keys({key:"Escape"});p.toggled({newState:"closed"});assert.equal(sent.length,2,"Esc는 바꾸지 않는다");
  p.cancelled=false;p.state.draft="11:35";p.toggled({newState:"closed"});assert.equal(sent.length,2,"그대로면 알리지 않는다");
});
test("시각 창: 정오와 자정, 언어별 표시",()=>{
  assert.equal(columns("12:03")[1].now,12);assert.equal(columns("12:03")[0].pick(0),"00:03");assert.equal(columns("00:03")[1].pick(12),"00:03");
  assert.equal(columns("13:00")[1].pick(12),"12:00");assert.equal(clockLabel("00:05"),"오전 12:05");assert.equal(clockLabel(""),"--:--");
  const before=globalThis.document;globalThis.document={documentElement:{}};
  setLocale("en","KRW");assert.equal(clockLabel("13:05"),"01:05 PM");
  setLocale("ja","KRW");assert.equal(clockLabel("13:05"),"午後 01:05");setLocale("ko","KRW");globalThis.document=before;
});
test("휴대폰의 기본 창은 돌리는 동안이 아니라 칸을 벗어날 때 한 번 알린다",()=>{
  const sent=[],p=mount(TimeWheel,{value:"10:00",change:v=>sent.push(v)});
  p.edit({target:{value:"11:00"}});p.edit({target:{value:"14:00"}});assert.deepEqual(sent,[]);
  p.commit();p.commit();assert.deepEqual(sent,["14:00"]);
  p.edit({target:{value:"15:00"}});p.componentWillUnmount();assert.deepEqual(sent,["14:00"]);
});
test("시각 아래에 순번, 사진 아래에 분류가 있고, 창 안에서는 순서 끌기가 시작되지 않는다",()=>{
  reset();put({days:[["g","s","x"]],length:"당일치기"});
  const p=open({items:[place("g",36,{group:"액티비티",category:"공방"}),place("s",36,{group:"스토어",category:"소장거리"}),place("x")]});
  const all=nodes(p.render()),kinds=all.filter(x=>x.props.className==="kindBadge");
  assert.deepEqual(all.filter(x=>x.props.className==="stopOrder").map(words),["1","2","3"]);
  assert.deepEqual(kinds.map(words),["공방","소장거리·관광기념품","일반 관광지"]);
  assert.match(readFileSync("apps/web/src/features/reorder.js","utf8"),/controls = "[^"]*\.timePop"/);
});
test("체류시간 미정은 고른 대로 남고, 계산은 기본 시간으로 한다",async()=>{
  reset();put({length:"당일치기",days:[["a","b"]],departure:"10:00"});
  const p=open({items}),stay=()=>{
    const label=nodes(p.render()).filter(x=>x.type==="label"&&words(x).startsWith("체류"))[0],select=nodes(label).find(x=>x.type==="select");
    return {select:select.props,text:words(label)};
  };
  await settle();
  assert.equal(stay().select.value,60,"고른 적이 없으면 기본 시간을 보여 준다");
  stay().select.onChange({target:{value:"30"}});await settle();
  assert.equal(stay().select.value,30);assert.equal(p.times()[0].duration,30);
  stay().select.onChange({target:{value:""}});await settle();
  assert.equal(stay().select.value,"");assert.match(stay().text,/^체류 · 60분으로 계산/);
  assert.equal(p.times()[0].duration,60,"뒤 일정은 기본 시간으로 계산한다");
  assert.equal(saved().stopSettings[0].a.minutes,null);
  const again=open({items}),label=nodes(again.render()).filter(x=>x.type==="label"&&words(x).startsWith("체류"))[0];
  assert.equal(nodes(label).find(x=>x.type==="select").props.value,"","다시 열어도 미정이다");
});
