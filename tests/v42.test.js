import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { provinceOf, provinceOptions, provinceFor } from "../apps/web/src/shared/regions.js";

test("province filters group districts without inventing a province for ambiguous addresses", () => {
  const rows = [
    {region:"경주",regionIds:["R/경북","R/경북/경주시"],regionKeys:["경북","경주"]},
    {region:"순천",regionIds:["R/전남","R/전남/순천시"],regionKeys:["전남","순천"]},
    {region:"여수",regionIds:["R/전남","R/전남/여수시"],regionKeys:["전남","여수"]},
    {region:"광주",regionIds:["R/경기","R/경기/광주시"],regionKeys:["경기","광주시"]},
    {region:"미확인"}
  ];
  assert.deepEqual(provinceOptions(rows),["경기","전남","경북"]);
  assert.equal(provinceOf(rows[3]),"경기");
  assert.equal(provinceFor("순천",rows),"전남");
  assert.equal(provinceFor("경주",rows),"경북");
  assert.equal(provinceOf(rows[4]),null);
});

test("member header preserves last unread count on request failure, opens inbox directly, never marks read", async () => {
  const context=vm.createContext({console});
  vm.runInContext(readFileSync(new URL("../apps/web/public/vendor/react.production.min.js",import.meta.url),"utf8"),context);
  const origFetch=globalThis.fetch;
  globalThis.React=context.React;
  globalThis.sessionStorage={getItem:()=>null};
  try {
    const {MemberMenu,ProfilePhoto}=await import("../apps/web/src/features/profile4.js"),{Avatar}=await import("../apps/web/src/features/avatar.js");
    let selected, calls=[];
    const user={id:"member",nickname:"tester",tint:"blue",tag:"4040"};
    const menu=new MemberMenu({user,select:k=>selected=k});
    menu.setState=function(p,cb){this.state={...this.state,...(typeof p==="function"?p(this.state):p)};cb?.()};
    globalThis.fetch=async(path,opts)=>{calls.push([path,opts.method]);return {ok:true,json:async()=>({notifications:[{id:"1",readAt:null}]})}};
    await menu.sync();assert.equal(menu.state.count,1);
    globalThis.fetch=async()=>{throw Error("offline")};await menu.sync();assert.equal(menu.state.count,1);assert.equal(menu.state.failed,true);
    function find(node,cls){if(Array.isArray(node))return node.map(n=>find(n,cls)).find(Boolean);if(!node?.props)return null;if(node.props.className===cls)return node;return find(node.props.children,cls)}
    const badge=find(menu.render(),"badge4 badge42");assert.ok(badge);badge.props.onClick();assert.equal(selected,"support");assert.deepEqual(calls,[["/api/notifications","GET"]]);
    globalThis.fetch=async()=>({ok:true,json:async()=>({notifications:[{id:"1",readAt:"2026-12-15"}]})});await menu.sync();assert.equal(menu.state.count,0);assert.ok(!find(menu.render(),"badge4 badge42"));
    menu.state.open=true;assert.ok(find(menu.render(),"menuWho42"));
    const profile=new ProfilePhoto({user,save:async()=>true});assert.ok(find(profile.render(),"avatarChoices42"));assert.ok(find(Avatar({user}),"avatar-shape"));
  } finally {globalThis.fetch=origFetch;delete globalThis.React;delete globalThis.sessionStorage;}
});
