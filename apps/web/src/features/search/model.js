import { beforePhotoless, canShowOnMap } from "../../shared/placePolicy.js";
import {parentOf,displayKey,matchesCategory,parents,travelParents} from "../../shared/categories.js";
import {FESTIVAL} from "../../shared/festival.js";
import {rankTags} from "./tagOrder.js";
import {keywords,textBoost} from "../../shared/searchText.js";
export const defaults = () => ({
  q: "",
  tags: [],
  category: "전체",
  region: "전체",
  visit: "전체",
  sort: "추천순",
  manual: false,
  // 검색어로 찾을 때 사용자가 보낸 조건. 화면의 태그와 지역은 서버가 검색어에서 뽑아 채우므로, 다시 찾을 때는 이것을 보낸다.
  sent: null,
  festivalTab: null,
  limit: 12,
});
export const sorting = [
  "추천순",
  "평점 높은 순",
  "리뷰 많은 순",
  "가격 낮은 순",
  "가격 높은 순",
  "유사도순",
];
// 내 주변 검색을 켰을 때만 고를 수 있는 정렬.
export const NEAREST = "가까운 순";
// 위치를 켜면 가까운 순으로 시작하고, 끄면 돌아온다. 직접 고른 정렬은 바꾸지 않는다.
export const sortWith = (sort, before, after) =>
  after && !before && sort === sorting[0] ? NEAREST : !after && sort === NEAREST ? sorting[0] : sort;
// 목록에 값이 하나도 없는 정렬은 골라도 달라지지 않으므로 막는다.
export const sortable = (items, sort) =>
  sort === sorting[1] || sort === sorting[2] ? items.some((x) => x.rating?.count > 0)
    : sort === sorting[3] || sort === sorting[4] ? items.some((x) => (x.price ?? x.displayPrice) != null) : true;
export function ordered(items, sort) {
  if(sort==="추천순"||sort==="유사도순"){
    return [...items].sort((a,b)=>(b.textBoost??0)-(a.textBoost??0)||
      (sort==="유사도순"?(b.similarity??0)-(a.similarity??0):0));
  }
  if (!sorting.slice(1).includes(sort)) return items;
  const value = (x) =>
    sort === sorting[1]
      ? x.rating?.mean
      : sort === sorting[2]
        ? x.rating?.count
        : (x.price ?? x.displayPrice);
  return [...items].sort((a, b) => {
    const x = value(a),
      y = value(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return sort === sorting[3] ? x - y : y - x;
  });
}
// 지금 고른 태그로 받은 답인지 본다. 고른 순서는 매칭도와 무관하다.
export const answersTags=(results,tags)=>results?.asked?.length===tags.length&&tags.every(x=>results.asked.includes(x));
// 지금 보이는 목록이 태그가 많이 맞는 순서인지 본다. 조건이 맞아도 실제 순서가 다르면 아니다.
export function orderedByMatch({tags,q,sort,distance,answered,items}){
  if(!tags.length||q.trim()||sort!==sorting[0]||distance||!answered?.length)return false;
  return (items[0]?.matchPercent||0)>0&&items.every((p,i)=>!i||beforePhotoless(items[i-1],p)||(items[i-1].matchPercent??0)>=(p.matchPercent??0));
}
export const categoryGroup=parentOf;
export const inCategory=(p,category)=>canShowOnMap(p)&&!p.duplicateOf&&
  matchesCategory(p,category);
function usedTags(items,category){
  return new Set(items.filter(p=>inCategory(p,category)).flatMap(p=>p.displayTags ?? p.tags ?? []));
}
// 여행 탐색 태그. 메뉴마다 순위 안의 태그만 모으고, 전체 탐색에서는 메뉴별로 나눈다. 빠진 태그는 이름으로 찾는다.
let lastItems,counted;
function tagCounts(items,category){
  if(lastItems!==items){lastItems=items;counted=new Map();}
  if(!counted.has(category)){
    const counts=new Map();
    for(const p of items)if(inCategory(p,category))
      for(const name of new Set(p.displayTags ?? p.tags ?? []))counts.set(name,(counts.get(name)||0)+1);
    counted.set(category,counts);
  }
  return counted.get(category);
}
export function tagSections(registry,items,category){
  return (category==="전체"?travelParents:[category]).map(name=>({name,tags:rankTags(registry.tags,tagCounts(items,name),registry.popular)}))
    .filter(x=>x.tags.length);
}
export function searchScope(page){
  return page==="store"?"store":page==="explore"?"travel":undefined;
}
export function scopedRegistry(registry,items,category,page){
  if(registry&&page==="explore"&&category==="전체"){
    const used=usedTags(items.filter(p=>travelParents.includes(parentOf(p.group||p.category))),category);
    return {...registry,groups:registry.groups.filter(g=>parentOf(g.name)!=="스토어"),
      tags:registry.tags.filter(x=>x.active!==false&&used.has(x.name))};
  }
  if(!registry||!category||category==="전체")return registry;
  const used=usedTags(items,category);
  const tags=registry.tags.filter(t=>t.active!==false&&used.has(t.name));
  const ids=new Set(tags.flatMap(t=>t.groups));
  const groups=registry.groups.filter(g=>ids.has(g.id)&&
    (g.name===categoryGroup(category)||!parents.includes(g.name)));
  return {...registry,tags,groups};
}
export function compatibleTags(items,category,tags){
  if(!category||category==="전체")return tags;
  const used=usedTags(items,category);
  return tags.filter(t=>used.has(t));
}
export function edit(s,k,v){
  const patch={manual:true,[k]:v};
  if(k==="category"&&v!==s.category){
    // 축제/공연 화면에는 태그 줄이 없으므로 보이지 않는 태그 조건을 남기지 않는다.
    patch.tags=displayKey(v)===FESTIVAL?[]:compatibleTags(s.items,v,s.tags);
    patch.festivalTab=null;
    const keys=keywords(s.q,s.region);
    if(s.results?.conditions?.categoryQuery || !s.items.some(p=>inCategory(p,v)&&textBoost(p,keys)>=3)){
      patch.q="";
      if(s.draft===s.q)patch.draft="";
    }
  }
  return patch;
}
export const activePage = (s) =>
  s.page === "search" ? (parentOf(s.category)==="스토어"?"store":s.origin || "explore") : s.page;
