// 통합 태그. 장소에 붙인 태그는 content_tag에도 적어 통계와 조회가 같은 연결을 본다.
import {placeSQL} from "../db.js";
export const normalized=s=>String(s??"").normalize("NFKC").trim().replace(/^#+/,"").trim().replace(/\s+/g," ").toLowerCase();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function load(c){
  const all=async sql=>(await c.query(sql))[0];
  const [groups,tags,terms,links,relations,questions,meta]=[await all("SELECT group_id id,name FROM tag_group ORDER BY group_id"),await all("SELECT tag_id id,tag_name name,use_yn FROM tag ORDER BY tag_id"),
    await all("SELECT tag_id id,term_text text,term_type type,language_code lang FROM tag_term ORDER BY term_id"),await all("SELECT tag_id id,group_id g FROM tag_group_mapping ORDER BY tag_id,group_id"),
    await all("SELECT from_tag_id f,to_tag_id t,relation_type type FROM tag_relation ORDER BY from_tag_id,to_tag_id,relation_type"),
    await all("SELECT service_id id,language_code lang,category_name category,question_text text,is_active active FROM assistant_question ORDER BY sort_order,question_id"),
    await all("SELECT record_data data FROM app_record WHERE record_kind='tag_meta' AND record_key='state'")];
  const byId=new Map(tags.map(t=>[Number(t.id),{id:Number(t.id),name:t.name,active:t.use_yn==="Y",groups:[],aliases:[],translations:{en:"",ja:""},selectable:false}]));
  for(const x of links)byId.get(Number(x.id)).groups.push(Number(x.g));
  for(const x of terms){
    const t=byId.get(Number(x.id));
    // 대표 이름이 등록된 태그만 고를 수 있다. 나머지는 검색용 원본 태그다.
    if(x.type==="canonical")t.selectable=true;
    else if(x.type==="alias")t.aliases.push(x.text);
    else if(x.lang in t.translations)t.translations[x.lang]=x.text;
  }
  const top=(rows,least)=>rows.reduce((n,r)=>Math.max(n,Number(r.id)+1),least);
  const state={revision:1,assignments:{},detached:{},...meta[0]?.data,groups:groups.map(g=>({id:Number(g.id),name:g.name})),tags:[...byId.values()],
    relations:relations.map(r=>({from:Number(r.f),to:Number(r.t),type:r.type})),questions:questions.map(q=>({...q,active:!!q.active}))};
  return [["state",{...state,nextId:Math.max(state.nextId||0,top(tags,1)),nextGroup:Math.max(state.nextGroup||0,top(groups,9))}]];
}
async function saveTag(c,t,old){
  await c.execute(old?"UPDATE tag SET tag_name=?,use_yn=? WHERE tag_id=?":"INSERT INTO tag(tag_name,use_yn,tag_id) VALUES(?,?,?)",[t.name,t.active?"Y":"N",t.id]);
  if(!old||!same([t.name,t.aliases,t.translations],[old.name,old.aliases,old.translations])){
    await c.execute("DELETE FROM tag_term WHERE tag_id=?",[t.id]);
    const terms=[...(t.selectable!==false?[[t.name,"canonical","ko"]]:[]),...t.aliases.map(a=>[a,"alias",null]),
      ...Object.entries(t.translations).filter(([,v])=>v).map(([lang,v])=>[v,"translation",lang])],seen=new Set();
    for(const [text,type,lang] of terms){
      // 같은 말이 별칭과 번역에 함께 있으면 앞의 것만 적는다.
      if(seen.has(normalized(text)))continue;
      seen.add(normalized(text));
      await c.execute("INSERT INTO tag_term(tag_id,term_text,normalized_term,term_type,language_code) VALUES(?,?,?,?,?)",[t.id,text,normalized(text),type,lang]);
    }
  }
  if(!same(t.groups,old?.groups)){
    await c.execute("DELETE FROM tag_group_mapping WHERE tag_id=?",[t.id]);
    for(const g of t.groups)await c.execute("INSERT INTO tag_group_mapping(tag_id,group_id) VALUES(?,?)",[t.id,g]);
  }
}
async function save(c,key,s,before){
  for(const g of s.groups)if(!before.groups.some(x=>same(x,g)))
    await c.execute(before.groups.some(x=>x.id===g.id)?"UPDATE tag_group SET name=?,normalized_name=? WHERE group_id=?":"INSERT INTO tag_group(name,normalized_name,group_id) VALUES(?,?,?)",[g.name,normalized(g.name),g.id]);
  const old=new Map(before.tags.map(t=>[t.id,t]));
  for(const t of s.tags)if(!same(t,old.get(t.id)))await saveTag(c,t,old.get(t.id));
  const link=r=>[r.from,r.to,r.type];
  for(const r of before.relations)if(!s.relations.some(x=>same(x,r)))await c.execute("DELETE FROM tag_relation WHERE from_tag_id=? AND to_tag_id=? AND relation_type=?",link(r));
  for(const r of s.relations)if(!before.relations.some(x=>same(x,r)))await c.execute("INSERT INTO tag_relation(from_tag_id,to_tag_id,relation_type) VALUES(?,?,?)",link(r));
  for(const [i,q] of s.questions.entries())if(!before.questions.some(x=>same(x,q)))
    await c.execute("INSERT INTO assistant_question(service_id,language_code,category_name,question_text,is_active,sort_order) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE is_active=VALUES(is_active)",[q.id,q.lang,q.category,q.text,q.active,i+1]);
  // 떼어 낸 태그는 지우지 않고 표시만 한다.
  for(const id of new Set([...Object.keys(s.assignments),...Object.keys(s.detached||{})])){
    if(same([s.assignments[id],s.detached?.[id]],[before.assignments[id],before.detached?.[id]]))continue;
    for(const tag of s.assignments[id]||[])await c.execute(`INSERT INTO content_tag(content_id,tag_id,is_assigned) SELECT content_id,?,1 FROM content WHERE service_id=? ON DUPLICATE KEY UPDATE is_assigned=1,is_detached=0`,[tag,id]);
    for(const tag of before.detached?.[id]||[])if(!(s.detached?.[id]||[]).includes(tag))await c.execute(`UPDATE content_tag SET is_detached=0 WHERE content_id=${placeSQL} AND tag_id=?`,[id,tag]);
    for(const tag of s.detached?.[id]||[])await c.execute(`UPDATE content_tag SET is_detached=1 WHERE content_id=${placeSQL} AND tag_id=?`,[id,tag]);
  }
  const {revision,nextId,nextGroup,assignments,detached}=s;
  await c.execute("INSERT INTO app_record(record_kind,record_key,record_data) VALUES('tag_meta','state',?) ON DUPLICATE KEY UPDATE record_data=VALUES(record_data)",[JSON.stringify({revision,nextId,nextGroup,assignments,detached})]);
}
export const tags={load,save,remove(){}};
