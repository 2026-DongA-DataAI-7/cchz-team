import {createHash} from "node:crypto";
import { regionGroup } from "./regions.js";
import { popularity } from "./popularity.js";
import { aliases as searchAliases, localeAliases } from "./search-terms.js";
let contentVersion = 0;
export const contentRevision=()=>contentVersion;
export function invalidate() {
  contentVersion++;
  vectorsCache = undefined;
}
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { snapshot, uiDemo } from "../../infrastructure/snapshot.js";
import { fail } from "../identity/index.js";
import { kept, isLive, onRevert } from "../../infrastructure/kept.js";
import { tags as tagTable, normalized as norm } from "../../infrastructure/tables/tags.js";
// Preserve original group IDs, including 6 for goods. Leave 5, 7 and 8 reserved.
import {parents as categories,parentOf as rootGroup,groupOf,canonical} from "../../../../web/src/shared/categories.js";
const categoryIds = [1, 2, 3, 4, 6];
const defaults = [
  "한옥",
  "도자기",
  "자개",
  "전통차",
  "막걸리",
  "한지",
  "단청",
  "공예",
  "전통주",
  "휴식",
  "역사",
  "문양",
  "향토음식",
  "건축",
  "제작기법",
  "산책",
];
const filename =
  process.env.TAG_STORE_PATH ||
  fileURLToPath(
    new URL(process.env.LOCAL_CATALOG==="empty"?"../../../../../data/local/tags-empty.json":uiDemo?"../../../../../data/local/tags-ui-demo.json":"../../../../../data/local/tags-v21.json", import.meta.url),
  );
const seed = () => {
  const items = snapshot().registry ? [] : snapshot().items;
  const names = [...new Set([...defaults, ...items.flatMap((i) => i.tags)])];
  return {
    revision: 1,
    nextId: names.length + 1,
    groups: categories.map((name, i) => ({ id: categoryIds[i], name })),
    nextGroup: 9,
    tags: names.map((name, i) => ({
      id: i + 1,
      name,
      active: true,
      groups: categories.flatMap((g, j) =>
        items.some((x) => groupOf(x) === g && x.tags.includes(name))
          ? [categoryIds[j]]
          : [],
      ),
      aliases: [],
      translations: { en: "", ja: "" },
    })),
    relations: [],
    assignments: {},
    questions: [
      {
        id: "ko-1",
        lang: "ko",
        category: "공방",
        text: "직접 도자기를 만들 수 있는 공방을 추천해 줘.",
        active: true,
      },
      {
        id: "ko-2",
        lang: "ko",
        category: "여행 계획",
        text: "경주에서 즐기는 전통문화 여행을 계획해 줘.",
        active: true,
      },
      {
        id: "ko-3",
        lang: "ko",
        category: "전통주",
        text: "전통주를 맛볼 수 있는 양조장을 찾아줘.",
        active: true,
      },
      {
        id: "ko-4",
        lang: "ko",
        category: "숙소",
        text: "조용히 쉴 수 있는 한옥 숙소를 찾아줘.",
        active: true,
      },
      {
        id: "ko-5",
        lang: "ko",
        category: "음식",
        text: "지역의 향토음식을 추천해 줘.",
        active: true,
      },
      {
        id: "ko-6",
        lang: "ko",
        category: "취향 발견",
        text: "한지와 자개를 활용한 전통문화를 찾고 싶어.",
        active: true,
      },
      {
        id: "en-1",
        lang: "en",
        category: "Craft",
        text: "Find a pottery workshop in Gyeongju.",
        active: true,
      },
      {
        id: "en-2",
        lang: "en",
        category: "Trip plan",
        text: "Plan a cultural trip in Gyeongju.",
        active: true,
      },
      {
        id: "en-3",
        lang: "en",
        category: "Traditional drinks",
        text: "Find makgeolli breweries.",
        active: true,
      },
      {
        id: "en-4",
        lang: "en",
        category: "Stay",
        text: "Find a hanok stay.",
        active: true,
      },
      {
        id: "en-5",
        lang: "en",
        category: "Food",
        text: "Find traditional food.",
        active: true,
      },
      {
        id: "en-6",
        lang: "en",
        category: "Craft",
        text: "Find Korean traditional crafts.",
        active: true,
      },
      {
        id: "ja-1",
        lang: "ja",
        category: "工房",
        text: "慶州で陶芸体験ができる工房を探して。",
        active: true,
      },
      {
        id: "ja-2",
        lang: "ja",
        category: "旅行計画",
        text: "慶州の伝統文化旅行を計画して。",
        active: true,
      },
      {
        id: "ja-3",
        lang: "ja",
        category: "伝統酒",
        text: "マッコリの醸造所を探して。",
        active: true,
      },
      {
        id: "ja-4",
        lang: "ja",
        category: "宿泊",
        text: "韓屋の宿を探して。",
        active: true,
      },
      {
        id: "ja-5",
        lang: "ja",
        category: "食事",
        text: "伝統料理を探して。",
        active: true,
      },
      {
        id: "ja-6",
        lang: "ja",
        category: "工芸",
        text: "韓国の伝統工芸を探して。",
        active: true,
      },
    ],
  };
};
let state = {...seed(),...structuredClone(snapshot().registry)};
try {
  state = JSON.parse(readFileSync(filename, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}

if (state.groups.some((g) => g.id === 5 && g.name === "전통주")) {
  state.groups = state.groups
    .filter((g) => ![5, 7, 8].includes(g.id))
    .map((g) => ({ ...g, name: rootGroup(g.name) }));
  for (const t of state.tags)
    t.groups = [
      ...new Set(t.groups.map((i) => ({ 5: 2, 7: 1, 8: 1 })[i] || i)),
    ];
}
for(const g of state.groups)if(g.id===6&&g.name==="굿즈"||g.id===2&&g.name==="공방/주조")g.name=rootGroup(g.name);
// MySQL에서는 DB의 태그가 기준이다.
const registry = kept("tags", { order: 2, table: tagTable, change: (key, value) => {if (value) {state = value;indexed = undefined;}}, restored: invalidate });
onRevert(invalidate);
let indexed, byId, byName;
function find(s) {
  if(indexed!==state){
    indexed=state; byId=new Map(); byName=new Map();
    for(const t of state.tags){
      byId.set(t.id,t);
      for(const name of [t.name,...t.aliases,...Object.values(t.translations)])
        if(name&&!byName.has(norm(name)))byName.set(norm(name),t);
    }
  }
  return typeof s==="number" ? byId.get(s) : byName.get(norm(s));
}
export const activeTag = (s) => {
  const t = find(s);
  return t?.active ? t.name : null;
};
export const knownTag = (s) => find(s);
export const tagRevision = () => state.revision;
export const activeRegistry=()=>state.tags.filter(t=>t.active).map(({id,name})=>({id,name}));
// 태그 목록에 나오는 태그만 센다.
const listed = (t) => t.active && t.selectable !== false;
export const countable = (id) => {
  const t = typeof id === "number" ? find(id) : null;
  return t && listed(t) ? { id: t.id, name: t.name } : null;
};
export const tagOrder = () => state.tags.filter(listed).map((t) => t.id);
export function popularityReport() {
  const { rows, ...rest } = popularity.report();
  return { ...rest, rows: rows.map((x) => ({ ...x, name: find(x.id)?.name ?? String(x.id), active: !!find(x.id)?.active })) };
}
export function publicTags() {
  return {
    revision: state.revision,
    contentVersion,
    regionGroup: regionGroup(),
    // DB에 이전 이름(공방/주조)으로 남은 묶음도 화면에는 지금 이름으로 준다. DB의 이름은 고치지 않는다.
    groups: state.groups.map((g) => categories.includes(canonical(g.name)) ? { ...g, name: canonical(g.name) } : g),
    tags: state.tags
      .filter(listed)
      .map(({ id, name, groups, translations, aliases }) => ({
        id,
        name,
        groups,
        translations,
        aliases,
      })),
    relations: state.relations.filter(
      (r) =>
        state.tags.some((t) => t.id === r.from && t.active) &&
        state.tags.some((t) => t.id === r.to && t.active),
    ),
    questions: state.questions.filter((q) => q.active),
    // 인기순 번호만 준다. 횟수는 관리자 화면에서만 본다.
    popular: popularity.popular().filter(countable),
  };
}
export const adminTags = () => ({
  ...structuredClone(state),
  regionGroup: regionGroup(),
});
function validateName(x) {
  const n = String(x ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/^#+/, "").trim().replace(/\s+/g," ");
  if (!n || n.length > 60) fail("이름을 1~60자로 입력하세요.");
  return n;
}
// 표는 악센트만 다른 이름(Cafe와 Café)을 같은 이름으로 본다. 저장하다 실패하지 않게 먼저 알린다.
const alike = new Intl.Collator("und", { sensitivity: "base" });
const twin = (rows, name, id) => rows.some((x) => x.id !== id && alike.compare(norm(x.name), norm(name)) === 0);
function uniqueName(draft, name, id) {
  const key = norm(name);
  const current = draft.tags.find(t => t.id === id);
  const existing = current && [current.name, ...current.aliases, ...Object.values(current.translations)].some(n => n && norm(n) === key);
  if (!existing) {
    const reservedRegion = regionGroup().tags.some(r => [r.name, r.abbr, ...r.aliases].some(n => norm(n) === key));
    const destinations = [
      ...Object.entries(searchAliases).filter(([n]) => norm(n) === key).map(([, n]) => n),
      ...Object.entries(localeAliases).filter(([, vs]) => vs.some(n => norm(n) === key)).map(([n]) => n),
    ];
    if (reservedRegion || destinations.some(n => !current || find(n)?.id !== current.id))
      fail("지역명 또는 기존 검색 동의어와 충돌합니다. 기존 태그를 사용하세요.", 409);
  }

  if (
    draft.tags.some(
      (t) =>
        t.id !== id &&
        [t.name, ...t.aliases, ...Object.values(t.translations)].some(
          (n) => n && norm(n) === norm(name),
        ),
    )
  )
    fail("이미 등록된 태그 또는 동의어입니다.", 409);
}
export function change(b, place = null) {
  const d = structuredClone(state);
  if (Number(b.revision) !== state.revision)
    fail("다른 변경이 먼저 저장됐습니다. 새로고침 후 다시 시도하세요.", 409);
  const t = d.tags.find((t) => t.id === Number(b.id));
  switch (b.action) {
    case "save": {
      const name = validateName(b.name);
      uniqueName(d, name, t?.id);
      if (twin(d.tags, name, t?.id)) fail("이미 등록된 태그 또는 동의어입니다.", 409);
      if (b.id && !t) fail("태그 없음", 404);
      const groups = [...new Set((b.groups || []).map(Number))];
      if (groups.some((id) => !d.groups.some((g) => g.id === id)))
        fail("존재하지 않는 그룹");
      const translations = {
        en: String(b.translations?.en || "")
          .trim()
          .slice(0, 120),
        ja: String(b.translations?.ja || "")
          .trim()
          .slice(0, 120),
      };
      for (const n of Object.values(translations))
        if (n) uniqueName(d, n, t?.id);
      if(b.aliases!==undefined&&(!Array.isArray(b.aliases)||b.aliases.some(n=>typeof n!=="string")))
        fail("별칭은 문자열 배열로 입력하세요.",400);
      const aliases=b.aliases===undefined?[...(t?.aliases||[])]:[...new Set(b.aliases.map(validateName))];
      for (const n of aliases) uniqueName(d, n, t?.id);
      if (t) {
        if (t.name !== name) aliases.push(t.name);
        Object.assign(t, {
          name,
          groups,
          translations,
          aliases: [...new Set(aliases)].filter(
            (x) => norm(x) !== norm(name),
          ),
        });
      } else
        d.tags.push({
          id: d.nextId++,
          name,
          groups,
          translations,
          aliases,
          active: true,
        });
      break;
    }
    case "toggle":
      if (!t) fail("태그 없음", 404);
      t.active = b.active === true;
      break;
    case "group": {
      const name = validateName(b.name);
      if (twin(d.groups, name))
        fail("이미 존재하는 그룹", 409);
      d.groups.push({ id: d.nextGroup++, name });
      break;
    }
    case "relation": {
      const from = Number(b.from),
        to = Number(b.to),
        type = String(b.type);
      if (
        from === to ||
        ![from, to].every((id) =>
          d.tags.some((t) => t.id === id && t.active),
        ) ||
        ![
          "하위 개념",
          "관련 개념",
          "소재",
          "제작기법",
          "색감",
          "분위기",
        ].includes(type)
      )
        fail("연관 태그 설정을 확인하세요.");
      if (
        !d.relations.some(
          (r) => r.from === from && r.to === to && r.type === type,
        )
      )
        d.relations.push({ from, to, type });
      break;
    }
    case "unlink":
      d.relations = d.relations.filter(
        (r) =>
          !(
            r.from === Number(b.from) &&
            r.to === Number(b.to) &&
            r.type === b.type
          ),
      );
      break;
    case "assign": {
      if (!place || place.id !== b.placeId) fail("장소 없음", 404);
      if (!t) fail("태그 없음", 404);
      if(b.on===true&&!t.active)fail("비활성 태그는 연결할 수 없어요.",409);
      if(typeof b.on!=="boolean")fail("연결 여부를 확인하세요.",400);
      const a = new Set(d.assignments[b.placeId] || []);
      d.detached ??= {};
      const detached = new Set(d.detached[b.placeId] || []);
      if (b.on===true) {
        detached.delete(t.id);
        if (!place.originalTagIds?.includes(t.id)) a.add(t.id);
      } else {
        a.delete(t.id);
        detached.add(t.id);
      }
      d.detached[b.placeId] = [...detached];
      d.assignments[b.placeId] = [...a];
      break;
    }
    case "question": {
      const text = String(b.text || "").trim();
      if (!text || text.length > 200) fail("질문 1~200자");
      const category = String(b.category || "여행 계획").slice(0, 30);
      const lang = ["ko", "en", "ja"].includes(b.lang) ? b.lang : "ko";
      d.questions.push({
        id: randomBytes(8).toString("hex"),
        text,
        category,
        lang,
        active: true,
      });
      break;
    }
    case "questionToggle": {
      const q = d.questions.find((q) => q.id === b.id);
      if (!q) fail("질문 없음", 404);
      q.active = b.active === true;
      break;
    }
    default:
      fail("지원하지 않는 변경");
  }
  d.revision++;
  if (isLive()) registry.set("state", d);
  else {
    mkdirSync(dirname(filename), { recursive: true });
    writeFileSync(filename + ".tmp", JSON.stringify(d, null, 2));
    renameSync(filename + ".tmp", filename);
    state = d;
  }
  return adminTags();
}
export function resolvePlace(p) {
  const names = [
    ...p.tags,
    ...(state.assignments[p.id] || [])
      .map((id) => state.tags.find((t) => t.id === id)?.name)
      .filter(Boolean),
  ];
  const detached = state.detached?.[p.id] || [];
  return {
    ...p,
    originalTagIds: tagIds(p.tags),
    ...(p.webTagIds ? {displayTags:[...new Set([...p.webTagIds.map(Number),...(state.assignments[p.id]||[])])]
      .filter(id=>!detached.includes(id)).map(find).filter(t=>t?.active && t.selectable!==false).map(t=>t.name)} : {}),
    tags: [
      ...new Set(
        names
          .map(activeTag)
          .filter((n) => n && !detached.includes(find(n)?.id)),
      ),
    ],
  };
}
export function activePrefs(tags) {
  return [...new Set(tags.map(activeTag).filter(Boolean))];
}
export function tagIds(tags) {
  return [
    ...new Set(
      tags
        .map(find)
        .filter(Boolean)
        .map((t) => t.id),
    ),
  ];
}
const termsOf = (t) => [t.name, ...t.aliases, ...Object.values(t.translations)].filter(Boolean);
export function inactiveTerms() {
  return state.tags.filter((t) => !t.active).flatMap(termsOf);
}
export function preserveInactive(tags) {
  return tags.filter((x) => {
    const t = find(x);
    return t && !t.active;
  });
}
export function tagTerms() {
  return state.tags.filter((t) => t.active).flatMap(termsOf);
}
export function relatedNames(tags) {
  const ids = new Set(
    tags
      .map(find)
      .filter((t) => t?.active)
      .map((t) => t.id),
  );
  return [
    ...new Set(
      state.relations
        .flatMap((r) =>
          ids.has(r.from)
            ? [r.to]
            : ids.has(r.to) && r.type !== "하위 개념"
              ? [r.from]
              : [],
        )
        .map((id) => state.tags.find((t) => t.id === id && t.active)?.name)
        .filter(Boolean),
    ),
  ];
}
let vectorsCache;
const signatures=new WeakMap();
// Rows can change in SQL without an administrator action here, so compare the text itself.
function textSignature(items){
  if(!signatures.has(items))signatures.set(items,createHash("sha1")
    .update(JSON.stringify(items.map(i=>[i.id,i.tags,i.description]))).digest("hex"));
  return signatures.get(items);
}
export function currentVectors(items) {
  const dynamic=items.filter(i=>i.id.startsWith("local-"));
  const signature=textSignature(items);
  if (
    vectorsCache?.signature===signature &&
    vectorsCache?.revision === state.revision &&
    vectorsCache?.version === snapshot().version
  )
    return vectorsCache.bundle;
  const base=snapshot();
  if(base.preview && !dynamic.length && !contentVersion && state.revision===1 && signature===textSignature(base.items))return base;
  const docs = items.map((p) => {
    const a = [
      ...p.tags.map(norm),
      ...((p.description || "").toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []).filter(
        (x) => !find(x) || find(x).active,
      ),
    ];
    const m = new Map();
    for (const x of a) m.set(x, (m.get(x) || 0) + 1);
    return m;
  });
  const df = new Map();
  for (const d of docs)
    for (const x of d.keys()) df.set(x, (df.get(x) || 0) + 1);
  const vocabulary = [...df.keys()].sort(),
    idf = vocabulary.map(
      (x) => Math.log((1 + docs.length) / (1 + df.get(x))) + 1,
    ),
    idx = new Map(vocabulary.map((x, i) => [x, i])),
    vectors = {};
  docs.forEach((d, i) => {
    const v = {};
    for (const [x, n] of d) v[idx.get(x)] = n * idf[idx.get(x)];
    const len = Math.hypot(...Object.values(v)) || 1;
    for (const k in v) v[k] /= len;
    vectors[items[i].id] = v;
  });
  const bundle = { vocabulary, idf, vectors };
  vectorsCache = {
    signature,
    revision: state.revision,
    version: snapshot().version,
    bundle,
  };
  return bundle;
}
