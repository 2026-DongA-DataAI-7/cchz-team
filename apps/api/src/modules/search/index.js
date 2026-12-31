import { isPaused, photoFirst } from "../../../../web/src/shared/placePolicy.js";
import { FESTIVAL, isEnded } from "../../../../web/src/shared/festival.js";
import { tree, parents, matchesCategory, canonical, parentOf } from "../../../../web/src/shared/categories.js";
import { compact, escapeRegExp, keywords, textBoost } from "../../../../web/src/shared/searchText.js";
import { matchesQuery } from "../tags/regions.js";
import {
  activeTag,
  knownTag,
  tagTerms,
  inactiveTerms,
  relatedNames,
  currentVectors,
} from "../tags/index.js";
import { localeAliases, aliases } from "../tags/search-terms.js";
import { offerFor } from "../reservation/index.js";
import { catalogue, metadata } from "../content/index.js";
import { snapshot } from "../../infrastructure/snapshot.js";
import { rank, normalize } from "../recommend/index.js";
const categoryTerms = new Map([...parents,...Object.values(tree).flat(),"전통주","양조장"]
  .map(k=>[compact(k),k==="전통주/양조장"||k==="양조장"?"전통주":k]));
for(const [word,key] of Object.entries({한옥숙소:"한옥스테이",카페:"디저트/카페",디저트:"디저트/카페",공방주조:"액티비티",공방체험:"공방",공연:"축제/공연",축제:"축제/공연",축제공연:"축제/공연",공연축제:"축제/공연",관광기념품:"소장거리·관광기념품",굿즈:"스토어",소장거리:"스토어",박물관:"박물관/전시",떡한과전통차:"디저트/카페",즐길거리:"관광지",숙박:"숙소",숙박시설:"숙소",전시:"박물관/전시"}))
  categoryTerms.set(word,key);
export function interpret(input, meta) {
  let q = normalize(input.q || "");
  if (/[a-z\u3040-\u30ff\u4e00-\u9fff]/i.test(q)) {
    const pairs = Object.entries(localeAliases)
      .flatMap(([k, vs]) => vs.map((v) => [v.toLowerCase(), k]))
      .sort((a, b) => b[0].length - a[0].length);
    for (const [v, k] of pairs) {
      if (/[a-z]/.test(v)) {
        q = q.replace(
          new RegExp(
            "(?<![a-z])" +
              escapeRegExp(v) +
              "(?![a-z])",
            "gi",
          ),
          k,
        );
      } else q = q.split(v).join(k);
    }
  }
  const requestedCategory = input.category === "양조장" ? "전통주" : canonical(input.category) || "전체";
  let region = input.region || "전체",
    category = requestedCategory,
    visit = input.visit || "전체";
  const excluded=new Set();
  q=q.replace(/([가-힣]+)\s*(?:빼고|제외|말고)/g,(_,word)=>{
    excluded.add(word.replace(/[은는을를]$/, ""));
    return " ";
  }).trim();
  const exclusions=[...excluded];
  const regionHits = matchesQuery(q);
  if (!regionHits.length)
    regionHits.push(
      ...meta.regions
        .filter((r) => r.length >= 2 && q.includes(normalize(r)))
        .sort((a, b) => b.length - a.length),
    );
  if (category === "전체") {
    if (/공방/.test(q) && !/양조|전통주/.test(q)) category = "공방";
    if (/전통주|양조장/.test(q)) category = "전통주";
    if (/전통음식|향토음식/.test(q)) category = "음식";
  }
  if (region === "전체" && regionHits.length === 1) region = regionHits[0];
  if (visit === "전체") {
    if (/예약\s*(없이|불필요|안\s*해도)|상시\s*방문/.test(q)) visit = "상시";
    else if (/예약\s*(필수|방문|가능)/.test(q)) visit = "예약";
  }
  let terms = Array.isArray(input.tags) ? input.tags : [];
  const dict = [...new Set([...tagTerms(), ...Object.keys(aliases)])].sort(
    (a, b) => b.length - a.length,
  );
  const found = [];
  for (const t of dict) {
    if (
      !(t === "전통" && /전통음식/.test(q)) &&
      q.includes(normalize(t)) &&
      !exclusions.some((e) => t.includes(e)) &&
      !found.some((x) => x.includes(t))
    )
      found.push(t);
  }
  terms = [
    ...new Set(
      [...terms, ...found]
        .map(
          (t) =>
            activeTag(aliases[t] || t) ||
            (!knownTag(aliases[t] || t) ? normalize(aliases[t] || t) : null),
        )
        .filter((t) => t && !exclusions.includes(t)),
    ),
  ];
  // Once a filter is edited, the visible selection supersedes automatic extraction.
  if (input.manual === true) {
    region = input.region || "전체";
    visit = input.visit || "전체";
    category = requestedCategory;
    terms = [
      ...new Set(
        (Array.isArray(input.tags) ? input.tags : [])
          .map((t) => activeTag(t) || (!knownTag(t) ? normalize(t) : null))
          .filter(Boolean),
      ),
    ];
  }
  // A category request selects the full branch, even for records with no tags.
  const branch = keywords(exclusions.length?q:input.q,region)
    .map(k=>categoryTerms.get(k)||categoryTerms.get(k.replace(/(?:추천|목록|전체)$/u,"")))
    .find(Boolean);
  if(branch && !input.manual){
    if(requestedCategory==="전체")category=branch;
    terms=[...new Set((Array.isArray(input.tags)?input.tags:[]).map(t=>activeTag(t)||(!knownTag(t)?normalize(t):null)).filter(Boolean))];
  }
  const inactiveOnly =
    !terms.length &&
    ((Array.isArray(input.tags) &&
      input.tags.length > 0 &&
      input.tags.every((t) => knownTag(t) && !activeTag(t))) ||
      inactiveTerms().some((t) => q.includes(normalize(t))));
  const needsConfirmation =
    regionHits.length > 1 && region === "전체" && !input.manual;
  const unparsed =
    !!q && !branch &&
    (!input.manual || !found.length) &&
    !terms.length &&
    !regionHits.length &&
    !exclusions.length &&
    visit === "전체";
  return {
    q,
    region,
    category,
    visit,
    tags: terms,
    exclusions,
    needsConfirmation,
    unparsed,
    categoryQuery: !!branch,
    inactiveOnly,
  };
}
function matchesVisit(item, visit) {
  if (visit === "전체") return true;
  if (isPaused(item)) return false;
  if (visit === "나들이 예약") return Boolean(offerFor(item));
  if (visit === "외부 사전 예약")
    return (item.reservationVisit??(item.visit==="예약")) && !offerFor(item);
  if(visit==="예약"&&item.reservationVisit!=null)return !!item.reservationVisit;
  if(visit==="상시"&&item.walkIn!=null)return !!item.walkIn;
  return item.visit === visit;
}
// 찾은 장소가 사용자가 정한 지역, 분류, 방문 방식, 제외 조건에 맞는지. AI 검색 결과도 같은 조건을 거친다.
export const fits=(i,c,input={})=>
  (input.ended===true&&canonical(c.category)===FESTIVAL||!isEnded(i)) &&
  (c.region === "전체" ||
    i.region === c.region ||
    i.regionKeys?.includes(c.region)) &&
  (input.scope!=="travel"||parentOf(i.group)!=="스토어") &&
  (input.scope!=="store"||matchesCategory(i,"스토어")) &&
  matchesCategory(i,c.category) &&
  matchesVisit(i, c.visit) &&
  !c.exclusions.some((e) =>
    i.region===e || i.regionKeys?.includes(e) ||
    [i.name, i.category, ...i.tags].some((t) => normalize(t).includes(e)),
  );
export async function search(input = {}, source = null) {
  // 끝난 축제는 축제/공연 화면이 따로 요청할 때만 준다. 도우미와 추천에는 나오지 않는다.
  const items = source || await catalogue(),
    meta = await metadata(items),
    c = interpret(input, meta);
  const query=c.exclusions.length?c.q:input.q;
  const literal=keywords(query);
  const keys=keywords(query,c.region);
  const scores=new Map(items.map(item=>[item.id,textBoost(item,keys)]));
  // A category word inside a name is a hint, not a user-selected constraint.
  const explicitTags=Array.isArray(input.tags)&&input.tags.length>0;
  const named=items.filter(i=>scores.get(i.id)>=3);
  if(!c.categoryQuery && !input.manual && named.length && !c.exclusions.length) {
    // Overlapping region names inside one complete title are not a multi-city request.
    const fullName=named.some(p=>literal.includes(compact(p.name)));
    if(fullName && c.needsConfirmation){
      c.needsConfirmation=false;
      c.unparsed=true;
    }
    if((!input.category||input.category==="전체") && c.category!=="전체" &&
      !named.some(p=>p.category===c.category||p.group===c.category)) c.category="전체";
    if((!input.region||input.region==="전체") && fullName &&
      !named.some(p=>p.region===c.region||p.regionKeys?.includes(c.region))) c.region="전체";
  }
  const filtered = items.filter(i=>fits(i,c,input));
  if(!explicitTags && !input.manual && c.tags.length){
    const direct=filtered.filter(i=>scores.get(i.id)>=3);
    if(direct.length){
      c.tags=c.tags.filter(tag=>direct.some(i=>i.tags.includes(tag)));
      if(!c.tags.length)c.unparsed=true;
    }
  }
  let results =
    c.needsConfirmation || c.inactiveOnly
      ? []
      : rank(filtered, c.tags, c.tags.length ? currentVectors(items) : {vocabulary:[],idf:[],vectors:{}});
  if (c.tags.length) {
    const related = relatedNames(c.tags);
    results = results
      .map((i) => {
        const hits = i.tags.filter(
          (t) => related.includes(t) && !i.matchedTags.includes(t),
        );
        return {
          ...i,
          relatedTags: hits,
          reason: i.matchedTags.length
            ? i.reason
            : hits.length
              ? "연관 태그: " + hits.join(", ")
              : i.reason,
        };
      })
      .filter((i) => i.matchedTags.length > 0 || i.relatedTags.length > 0 ||
        (!explicitTags && !input.manual && scores.get(i.id)>0))
      .sort(
        (a, b) =>
          (b.matchPercent ?? 0) - (a.matchPercent ?? 0) ||
          b.relatedTags.length - a.relatedTags.length ||
          b.similarity - a.similarity,
      );
  }
  if (c.unparsed && !["공방", "양조장", "전통음식"].includes(c.q))
    results = results.filter((i) =>
      scores.get(i.id)>0 || keys.some(k=>compact(i.address).includes(k)) ||
      normalize(i.name + " " + i.address + " " + i.description).includes(c.q),
    );
  // Stable sort retains tag coverage, related tags and TF-IDF inside each tier.
  // 가게 이름을 친 검색인지 본다. "한옥", "경주"처럼 태그, 지역, 분류인 말은 이름으로 치지 않는다.
  const common=new Set([...meta.tags,...meta.regions,...meta.categories,...tagTerms()].map(compact));
  const typed=keys.filter(k=>!common.has(k));
  if(keys.length)results=results.map(i=>({...i,textBoost:scores.get(i.id),...(typed.some(k=>compact(i.name).includes(k))?{named:true}:{})}))
    .sort((a,b)=>b.textBoost-a.textBoost);
  results=photoFirst(results);
  return {
    conditions: c,
    results,
    notice: c.inactiveOnly
      ? "비활성 태그는 추천에 사용하지 않습니다. 다른 태그를 선택해 주세요."
      : c.needsConfirmation
        ? "여러 지역이 감지됐어요. 지역을 선택해 주세요."
        : results.length < 5
          ? "조건에 맞는 콘텐츠가 적어요. 조건을 자동으로 넓히지 않았습니다."
          : "",
    version: snapshot().version,
  };
}
