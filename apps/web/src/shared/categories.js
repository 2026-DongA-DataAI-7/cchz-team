// Existing source categories drive booking and product forms. Keep them stable.
export const tree = {
  관광지:["일반 관광지","사찰","박물관/전시","문화시설","국보","전통시장"],
  액티비티:["공방","전통주/양조장","전통놀이","축제/공연"],
  숙소:["일반 숙소","한옥스테이","템플스테이"],
  음식:["음식점","한식","디저트/카페"],
  스토어:["소장거리·관광기념품"],
};
// 액티비티 중 공방과 양조장 체험이 아닌 것. 관광지와는 관리자가 서로 바꿀 수 있다.
export const eventKinds = ["전통놀이","축제/공연"];
// 사업자가 예약을 열 수 있는 원본 분류. 서버와 사업자 화면이 함께 본다.
export const bookableKinds = ["공방","전통주","전통놀이"];
// Keep the complete tree available to imports, search and listing editors.
export const exploreTree = {...tree, 숙소:tree.숙소.filter(child=>child!=="일반 숙소")};
export const SUB_ICON = {
  "일반 관광지":"map-pin",사찰:"temple-keep","박물관/전시":"building-bank",
  문화시설:"building-community",국보:"award",전통시장:"building-store",
  공방:"hammer","전통주/양조장":"glass-full",전통놀이:"spinning-top","축제/공연":"confetti",
  한옥스테이:"home-heart",템플스테이:"temple-keep",
  음식점:"tools-kitchen-2",한식:"bowl-chopsticks","디저트/카페":"coffee",
};
export const parents = Object.keys(tree);
export const travelParents=parents.filter(x=>x!=="스토어");
const aliases=new Map([
  ["굿즈","스토어"],["박물관","박물관/전시"],["박물관·전시","박물관/전시"],
  ["전통주·양조장","전통주/양조장"],["떡·한과·전통차","디저트/카페"],
  ["즐길거리","관광지"],
  // DB와 저장된 기록에 남아 있는 이전 이름.
  ["공방/주조","액티비티"],["공방 체험","공방"],["공연·축제","축제/공연"]
]);
export const canonical=k=>aliases.get(k)||k;
// 지금 이름과 그 이름으로 바뀐 이전 이름들. DB에는 이전 이름(공방/주조)이 그대로 남아 있을 수 있다.
export const namesOf=k=>[k,...[...aliases].filter(([,now])=>now===k).map(([old])=>old)];
const groups = new Map(Object.entries(tree).flatMap(([g,list])=>list.map(k=>[k,g])));
const legacy = new Map([
  ["전통주","액티비티"],["양조장","액티비티"],["소장거리","스토어"],["무형유산","관광지"]
]);
export const parentOf = k => groups.get(canonical(k)) || legacy.get(k) || canonical(k);
export const displayKey = k => ["전통주","양조장"].includes(k)?"전통주/양조장":canonical(k);
// Keep the product/booking source type separate from the navigation label.
export function listingCategory(group,child){
  if(canonical(group)==="스토어")return "소장거리";
  if(canonical(group)==="액티비티"){
    const kind=displayKey(child);
    return kind==="전통주/양조장"?"전통주":eventKinds.includes(kind)?kind:"공방";
  }
  return canonical(group);
}
export function optionsFor(category){
  const all=Object.hasOwn(tree,parentOf(category))?tree[parentOf(category)]:[];
  if(category==="공방")return ["공방"];
  if(["전통주","양조장"].includes(category))return ["전통주/양조장"];
  return all;
}
// 사업자가 고를 수 있는 세부 분류. 축제/공연은 관리자가 맡는다.
export const partnerOptions = category => optionsFor(category).filter(k=>k!=="축제/공연");
// 게시된 장소를 바로잡을 때 고를 수 있는 세부 분류. 관광지로 들어온 행사와 놀이를 옮길 수 있다.
export function correctionsFor(category){
  return category==="관광지"||eventKinds.includes(category)?[...tree.관광지,...eventKinds]:optionsFor(category);
}
// 분류한 결과가 속한 메뉴. 관광지로 저장된 축제도 액티비티에 나온다.
export const groupOf = p => parentOf(classify(p)||p.category);
// 아직 장소가 하나도 없는 분류.
export const emptyKinds = items => eventKinds.filter(k=>!items.some(p=>matchesCategory(p,k)));
export function classify(p){
  if(p.normalized && !p.subcategory)return null;
  const opts=correctionsFor(canonical(p.category));
  const chosen=displayKey(p.subcategory||p.info?.["세부 분류"]||p.info?.["세부 유형"]||(p.category==="공방"?null:p.category));
  if(opts.includes(chosen))return chosen;
  const tags=p.tags||[], name=p.name||"";
  switch(parentOf(p.category)){
    case "숙소":
      if(tags.includes("템플스테이")||/템플스테이|사찰 체험/.test(name))return "템플스테이";
      return tags.includes("한옥")||/한옥/.test(name)?"한옥스테이":"일반 숙소";
    case "액티비티":
      return p.category==="전통주"?"전통주/양조장":eventKinds.includes(p.category)?p.category:"공방";
    case "음식":
      if(/카페|다실|디저트|찻집/.test(name)||tags.some(t=>["전통차","디저트","카페"].includes(t)))return "디저트/카페";
      return tags.includes("한식")?"한식":"음식점";
    case "관광지":
      if(tags.includes("전통시장")||/시장|장터/.test(name))return "전통시장";
      if(tags.includes("공연")||/공연|축제/.test(name))return "축제/공연";
      if(tags.some(t=>["박물관","전시","박물관·전시","박물관/전시"].includes(t))||/박물관|전시관/.test(name))return "박물관/전시";
      return opts.find(k=>tags.includes(k)||k===p.category)||"일반 관광지";
    default:return opts[0]||p.category;
  }
}
export function matchesCategory(p,key){
  if(!key||key==="전체")return true;
  key=canonical(key);
  if(parents.includes(key))return p.menus?.includes(key)||parentOf(p.group||p.category)===key;
  if(key==="공방"&&p.normalized)return parentOf(p.group||p.category)==="액티비티"&&(!p.subcategory||displayKey(p.subcategory)==="공방");
  return (key==="공방"&&p.category===key)||classify(p)===displayKey(key);
}
