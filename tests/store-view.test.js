import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
const saved=new Map();
Object.assign(globalThis,{React:ctx.React,location:{hash:"",pathname:"/"},window:globalThis,sessionStorage:{getItem:()=>null},
  localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}});
const {Store,ems}=await import("../apps/web/src/features/store.js");
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(""):x?.props?text(x.props.children):String(x??"");
const item=(id,price,popularity)=>({id,title:id,price,popularity,likes:0,stock:1,category:"c",company:"s"});
const items=[item("first",300,1),item("second",100,3),item("third",200,2)];
function open(){
  const view=new Store({select(){}});
  view.setState=p=>Object.assign(view.state,p);
  view.state.data={items,orders:[]};
  return view;
}
const titles=v=>nodes(v.render()).filter(x=>x.props.className==="shopTile").map(x=>text(nodes(x.props.children).find(n=>n.type==="strong")));
test("products sort by popularity, registration and price without changing the source list",()=>{
  const v=open(),pick=value=>nodes(v.render()).find(x=>x.type==="select").props.onChange({target:{value}});
  assert.deepEqual(titles(v),["second","third","first"]);
  for(const [key,order] of [["newest",["third","second","first"]],["asc",["second","third","first"]],["desc",["first","third","second"]]]){
    pick(key);assert.deepEqual(titles(v),order);
  }
  assert.deepEqual(items.map(x=>x.id),["first","second","third"]);
});
test("the compact view is remembered for the next visit",()=>{
  const v=open(),dense=x=>nodes(x.render()).some(n=>n.props.className==="shopGrid dense");
  assert.equal(dense(v),false);
  nodes(v.render()).find(x=>x.type==="button"&&text(x)==="많이 보기").props.onClick();
  assert.equal(dense(v),true);assert.equal(dense(open()),true);
  nodes(v.render()).find(x=>x.type==="button"&&text(x)==="크게 보기").props.onClick();
  assert.equal(dense(open()),false);
});
test("longer product names ask for smaller text and keep the full name",()=>{
  assert(Number(ems("손으로 빚은 백자 찻잔 세트"))>Number(ems("한지 등")));
  assert.equal(Number(ems("")),1);
  const name=nodes(open().render()).find(x=>x.type==="strong"&&x.props.title==="first");
  assert.equal(name.props.style["--ems"],ems("first"));
});
