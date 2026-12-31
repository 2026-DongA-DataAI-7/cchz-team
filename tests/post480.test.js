import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {postFields} from "../apps/api/src/modules/content/fields.js";
import {review,summary} from "../apps/api/src/modules/reviews/index.js";
import {projectMedia,moderateMedia} from "../apps/api/src/modules/content/media.js";
import {products} from "../apps/api/src/infrastructure/tables/shops.js";
const read=p=>readFileSync(p,"utf8");
const ctx=vm.createContext({console});
vm.runInContext(read("apps/web/public/vendor/react.production.min.js"),ctx);
globalThis.React=ctx.React;
const {Reviews,ScorePicker,stars}=await import("../apps/web/src/features/reviews.js");
const {PostEditor,Post,InlineText}=await import("../apps/web/src/features/postEditor.js");
const {ClosedDays}=await import("../apps/web/src/features/listingInputs.js");
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
const button=(x,l)=>nodes(x).find(n=>n.type==="button"&&n.props.children===l);
const src="data:image/jpeg;base64,"+readFileSync("apps/web/public/assets/craft.jpg").toString("base64");
test("ten half-star hit targets map to the compatible API and valid ranges",()=>{
  const place={id:"rating480",name:"테스트"};
  let score;
  const choices=nodes(ScorePicker({value:0,change:v=>score=v})).filter(n=>n.type==="button");
  assert.equal(choices.length,10);
  const send=(id,v)=>review({role:"member",id,phoneVerified:true},{action:"save",score:v,text:"체험을 직접 해 보고 남기는 후기입니다."},place,[]);
  choices.forEach((n,i)=>{
    n.props.onClick();assert.equal(score,(i+1)/2);assert.equal(n.props["aria-label"],(i+1)/2+" / 5");
    send(String(i),score);
  });
  assert.equal(summary(place.id).mean,2.75);
  assert.equal(stars(3.5).props.children[3].props.className,"half39");
  for(const bad of [0,5.5,1.1,3.75,"4",null])assert.throws(()=>send("bad",bad),/별점/);
});
test("review summary shows a five point average and five rows that count half points upward",()=>{
  const scores=[5,4.5,4,3.5,1,0.5];
  const c=new Reviews({place:"p",user:null});
  c.state={...c.state,list:scores.map((score,i)=>({id:"r"+i,score,images:[],at:"2026-12-29",author:"a",text:"t",kind:"일반 방문"}))};
  const all=nodes(c.render()),bars=all.filter(n=>n.type==="progress");
  assert.deepEqual(bars.map(n=>n.props["aria-label"]),["5 / 5","4 / 5","3 / 5","2 / 5","1 / 5"]);
  assert.deepEqual(bars.map(n=>n.props.value),[2,2,0,0,2]);
  assert.equal(all.find(n=>n.props.className==="summary39").props.children[0].props.children[0].props.children,"3.1");
  assert.deepEqual(all.filter(n=>n.type==="small"&&n.props.children?.[1]===" / 5").map(n=>n.props.children[0]),scores);
});
test("post editor updates current blocks, reorders photos, and retains plain text for old readers",()=>{
  const item={description:"기존 소개"};
  const c=new PostEditor({item,change:x=>Object.assign(item,x),label:"설명"});
  const click=l=>button(c.render(),l).props.onClick();
  click("B");click("문단 추가");
  nodes(c.render()).filter(x=>x.type===InlineText)[1].props.change({text:"두 번째"});
  assert.equal(item.description,"기존 소개\n두 번째");
  item.blocks.push({src,text:"사진 설명"});
  click("아래로");assert.equal(item.blocks[1].bold,true);
  assert.equal(nodes(Post({item})).find(x=>x.type==="img").props.alt,"사진 설명");
  assert.equal(nodes(Post({item})).filter(x=>x.type==="p")[1].props.style.fontWeight,700);
});
test("closed day presets exclude weekdays, retain multiple weekdays and toggle off",()=>{
  let value="";
  const click=l=>button(ClosedDays({value,change:x=>value=x}),l).props.onClick();
  click("월요일");click("화요일");assert.equal(value,"월요일, 화요일");
  click("연중무휴");assert.equal(value,"연중무휴");click("수요일");assert.equal(value,"수요일");
  click("수요일");assert.equal(value,"");
});
test("photo moderation removes body photos across place and item projections",()=>{
  const blocks=[{src,text:"숨길 사진"},{text:"공개"}],p={id:"post480",name:"검증",blocks,products:[{title:"체험",blocks}]};
  const admin=projectMedia(p,true);
  moderateMedia({id:"admin"},admin,{action:"hide",mediaId:admin.media[0].id,reason:"검증"});
  const next=projectMedia(p);
  assert.equal(next.blocks.length,1);assert.equal(next.products[0].blocks.length,1);
  assert.equal(p.blocks.length,2);
});
test("server allows only typed post data and local JPEG photos",()=>{
  const x=postFields({blocks:[{text:"본문",size:999,color:"red",face:"unsupported",html:"ignored"}]},"소개");
  assert.equal(x.blocks[0].size,16);assert.equal(x.blocks[0].html,undefined);
  assert.throws(()=>postFields({blocks:[{src:"invalid",text:"a"}]},"소개"),/사진/);
  assert.throws(()=>postFields({description:"가".repeat(20001)},"소개"),/20,000/);
  assert.equal(postFields({description:"기존 설명"},"소개").description,"기존 설명");
});
test("MySQL schema and migration agree, extracted score CHECK executes on SQLite",()=>{
  const schema=read("database/history/nadeuri_v4.8.0_schema.sql"),migration=read("database/history/migrations/migrate_v4.7.7_to_v4.8.0.sql");
  const check=schema.match(/ck_review_half` CHECK (.*),/)[1];
  assert.ok(migration.includes(check));
  assert.match(migration,/DROP CHECK ck_review_1/);
  assert.equal((schema.match(/description` MEDIUMTEXT/g)||[]).length,2);
  assert.equal((schema.match(/CREATE TABLE /g)||[]).length,40);
  const db=new DatabaseSync(":memory:");
  db.function("MOD",(a,b)=>a%b);
  db.exec("CREATE TABLE review(score DECIMAL(2,1) NOT NULL CHECK "+check+")");
  const insert=db.prepare("INSERT INTO review VALUES (?)");
  for(let i=1;i<=10;i++)insert.run(i/2);
  for(const bad of [null,0,0.25,3.2,5.5])assert.throws(()=>insert.run(bad));
  db.close();
});
test("MySQL product update keeps structured post JSON, price and stock",async()=>{
  let sql,args;
  const c={execute:async(q,a)=>{sql=q;args=a;return [{affectedRows:1}];}};
  const item={id:"prod",owner:"owner",placeId:"place",title:"제품",description:"가".repeat(1500),blocks:[{text:"설명"},{src,text:"사진"}],price:1200,stock:3,state:"pending",revision:"rev"};
  await products.save(c,item.id,item,item);
  assert.match(sql,/^UPDATE content_item SET .*extra_detail=\? WHERE item_type='product'/);
  assert.deepEqual(JSON.parse(args[5]),item);assert.equal(args[1].length,1500);
  assert.deepEqual([args[2],args[3],args.at(-1)],[1200,3,"prod"]);
});
test("an administrative correction keeps approved photos and paragraph formatting",async()=>{
  const {revise,overlay}=await import("../apps/api/src/modules/content/quality.js");
  const p={id:"edit480",name:"공방",address:"서울",description:"원문",operation:"정상 영업",blocks:[{text:"원문",bold:true},{src,text:"공방"}]};
  await revise({id:"admin"},p,{...p,description:"정정",reason:"오자 수정"});
  assert.deepEqual(overlay(p).blocks,[{text:"정정",bold:true},{src,text:"공방"}]);
});
test("multiple body photos append without a count cap and keep text typed during encoding",async()=>{
  const item={description:"시작"};
  const pending=[];
  const c=new PostEditor({item,change:v=>Object.assign(item,v),busy:v=>pending.push(v)});
  c.setState=x=>Object.assign(c.state,x);
  globalThis.document={createElement:()=>({getContext:()=>({drawImage(){}}),toDataURL:()=>src})};
  globalThis.createImageBitmap=async()=>({width:200,height:150,close(){}});
  try{
    const done=c.append(Array(25).fill({type:"image/jpeg",size:80}));
    item.description="편집 중";
    await done;
    assert.deepEqual(pending,[true,false]);assert.equal(item.description,"편집 중");
    assert.equal(item.blocks.filter(b=>b.src===src).length,25);
  }finally{delete globalThis.document;delete globalThis.createImageBitmap;}
});

import {formatRange,editText,spans,formatBlock,faces} from "../apps/web/src/shared/post.js";
test("inline text retains neighboring styles and removes only the highlighted style",()=>{
  const item={description:"전주 도자기 체험"};
  const c=new PostEditor({item,change:v=>Object.assign(item,v),label:"설명"});
  c.forceUpdate=()=>{};
  c.select(0,[3,6]);
  button(c.render(),"B").props.onClick();
  nodes(c.render()).find(n=>n.props.type==="color").props.onChange({target:{value:"#297a41"}});
  const size=nodes(c.render()).find(n=>n.type?.name==="SizeField");
  const field=new size.type(size.props);
  field.setState=v=>Object.assign(field.state,v);
  const input=nodes(field.render()).find(n=>n.props.type==="number");
  input.props.onChange({target:{value:"23"}});input.props.onBlur();
  const saved=postFields(item,"소개");
  assert.deepEqual(saved.blocks[0].runs.map(r=>[r.text,r.bold,r.size]),[["전주 ",false,16],["도자기",true,23],[" 체험",false,16]]);
  assert.equal(saved.description,item.description);
  const rendered=nodes(Post({item:saved})).filter(n=>n.type==="span");
  assert.equal(rendered[1].props.style.color,"#297a41");
  c.select(0,[4,5]);button(c.render(),"서식 지우기").props.onClick();
  assert.deepEqual(item.blocks[0].runs.map(r=>r.bold),[false,true,false,true,false]);
});
test("inserting, replacing and deleting across spans preserves text, line breaks and previous paragraph format",()=>{
  const b=formatRange({text:"오늘\n서울 여행",align:"right"},3,5,{bold:true,face:"gothic"});
  const next=editText(b,"오늘\n서울시 여행",6);
  assert.equal(next.runs[1].text,"서울시");
  assert.equal(next.runs[1].bold,true);
  assert.equal(editText(next,"오늘\n 여행",3).text,"오늘\n 여행");
  assert.equal(editText(b,"오늘\n경주 여행",5).runs[1].face,"gothic");
  const joined=formatRange(b,3,5,formatBlock({}));
  assert.equal(spans(joined).length,1);assert.equal(joined.align,"right");
  assert.equal(joined.text,b.text);
});
test("accept custom sizes and registered fonts only, reject inconsistent runs",()=>{
  for(const size of [10,13,23,57,96])assert.equal(formatBlock({size}).size,size);
  for(const size of [9,97,15.5,"20"])assert.equal(formatBlock({size}).size,16);
  assert.equal(faces.length,9);
  assert.throws(()=>postFields({blocks:[{text:"ab",runs:[{text:"a"}]}]},"소개"),/부분 서식/);
  const row=postFields({blocks:[{text:"ab",runs:[{text:"a",color:"bad",html:"bad"},{text:"b",face:"georgia"}]}]},"소개");
  assert.equal(row.blocks[0].runs[0].html,undefined);
  assert.equal(row.blocks[0].runs[0].color,"#1e293b");
});
test("compact header budgets separate space for search, controls and the row gap",()=>{
  const css=read("apps/web/src/shared/member.css").split("@media screen and (max-width:1150px)")[1].split("@media")[0];
  const height=Number(css.match(/grid-template-rows:(\d+)px auto/)[1]);
  const gap=Number(css.match(/row-gap:(\d+)px/)[1]);
  const pad=Number(css.match(/padding-block:(\d+)px/)[1]);
  assert.match(css,/\.topbar\{display:grid/);
  assert.match(css,/\.topbar \.dock-slot\{[^}]*height:46px/);
  assert.match(css,/\.topbar \.search\{[^}]*height:100%/);
  assert.ok(height+gap+2*pad+44+1<=115);
});
