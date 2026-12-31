import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {answer} from "../apps/api/src/modules/assistant/index.js";
const ask=async(q,input)=>{
  let items=[],plan=null;
  await answer(q,new AbortController().signal,x=>{if(x.type==="resources")({items,plan}=x);},"ko",input);
  return {ids:items.map(p=>p.id),names:items.map(p=>p.name),stops:plan?.stops?.map(x=>x.id)||[]};
};
// v5.0.10: 일정을 부탁하면 장소 목록 없이 일정만 온다. 그래서 추천은 장소를 찾는 말로, 코스는 일정을 부탁하는 말로 나눠 본다.
test("여행 도우미: 관심 없음은 추천과 코스에서 빠지고, 이름을 물으면 답한다",async()=>{
  const q="경주 추천해 줘",trip="경주 1박 2일 여행 일정 추천해 줘",all=await ask(q),course=await ask(trip);
  assert.ok(all.ids.length>1&&course.stops.length>1&&!course.ids.length);
  const hidden=[course.stops[0]],less=await ask(q,{hidden}),shorter=await ask(trip,{hidden});
  assert.ok(all.ids.includes(hidden[0]),"코스의 첫 곳이 추천에도 있어야 견줄 수 있다");
  assert.ok(!less.ids.includes(hidden[0])&&!shorter.stops.includes(hidden[0])&&less.ids.length>0&&shorter.stops.length>0);
  assert.ok((await ask(all.names[all.ids.indexOf(hidden[0])]+" 알려줘",{hidden})).ids.includes(hidden[0]));
  assert.deepEqual(await ask(q,{hidden:[]}),all);
  assert.deepEqual(await ask(trip,{hidden:[]}),course);
});
