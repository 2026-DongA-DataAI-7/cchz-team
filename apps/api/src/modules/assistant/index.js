import { aiSearch } from "./aiSearch.js";
import { byWords } from "./words.js";
import { craftsIn, madeOf, placesOf } from "./craft.js";
import { followUp } from "./follow.js";
import { compact, textBoost } from "../../../../web/src/shared/searchText.js";
import { hurting, risky, withoutHurt } from "./care.js";
import { asksStay } from "./stay.js";
import { parentOf } from "../../../../web/src/shared/categories.js";
import { FESTIVAL } from "../../../../web/src/shared/festival.js";
import { addDays, todayInKorea } from "../../../../web/src/shared/koreanDate.js";
import { point, distance } from "../../../../web/src/shared/geo.js";
import { pictured } from "../../../../web/src/shared/placePolicy.js";
import {
  space,
  cosine,
  available,
} from "../../../../web/src/shared/vectors.js";
import { matchesQuery } from "../tags/regions.js";
import { readDraft, understand, act, pointsAtDraft, hint, noDraft, editsByNumber } from "../plans/edit.js";
import { plan, isTrip, mentions } from "../plans/index.js";
import { titleOf } from "../../../../web/src/features/planModel.js";
import { search, fits } from "../search/index.js";
import { catalogue, getPlace, metadata } from "../content/index.js";
import { offerFor, slots } from "../reservation/index.js";
import { bookingOpen } from "../reservation/settings.js";
import * as sqlBooking from "../../infrastructure/booking.js";
import { mode } from "../../infrastructure/db.js";
import { relatedNames, tagRevision } from "../tags/index.js";
// 해를 빼고 말한 날짜가 이만큼 안에 지났으면 다음 해로 넘기지 않는다.
const RECENT_DAYS = 31;
export function parseBooking(q, previous = {}) {
  const { past, ...state } = readBooking(q, previous);
  return state;
}
// past: 이번 말에서 지난 날짜를 말해 날짜를 정하지 않았다.
// 어제 뒤에 "말한", "봤던", "짜 준"처럼 지난 일을 꾸미는 말이 오면 앞의 대화를 가리킨다. "어제 출발한"은 날짜다.
const SAID_BEFORE = /(?:어제|그저께|그제)(?:에|도)?\s*(?!출발|떠[나난])(?:[가-힣]+\s)?[가-힣]*(?:[한던본짠준린]|만든|받은)(?=\s|$)/;
function readBooking(q, previous) {
  const today = todayInKorea();
  let date = previous.date || null,
    quantity = previous.quantity || 1,
    time = previous.time || null;
  const explicit = q.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const monthDay = q.match(
    /(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일/,
  );
  const weekday = q.match(/(?:(이번|다음)\s*주\s*)?(월|화|수|목|금|토|일)요일/);
  if (explicit) date = explicit[1];
  else if (monthDay) {
    const rest = `${monthDay[2].padStart(2, "0")}-${monthDay[3].padStart(2, "0")}`;
    date = `${monthDay[1] || today.slice(0, 4)}-${rest}`;
    // 해를 말하지 않은 날짜가 한참 지났으면 다음 해다. (12월에 말한 "1월 5일")
    // 지난 지 얼마 안 된 날짜는 잘못 말했을 수 있어 정하지 않고 다시 묻는다. (12월 31일에 말한 "12월 30일")
    if (!monthDay[1] && date < addDays(today, -RECENT_DAYS))
      date = `${Number(today.slice(0, 4)) + 1}-${rest}`;
  }
  // "어제"는 앞에서 말한 날짜를 이어 쓰지 않고 다시 묻는다.
  // "어제 말한 일정", "어제 본 곳"의 어제는 앞의 대화를 가리키는 말이라 날짜로 읽지 않는다.
  else if (/어제|그저께|그제|yesterday|昨日|一昨日/i.test(q) && !SAID_BEFORE.test(q)) date = addDays(today, -1);
  else if (/모레|day after tomorrow|明後日/i.test(q)) date = addDays(today, 2);
  else if (/내일|tomorrow|明日/i.test(q)) date = addDays(today, 1);
  else if (/오늘|today|今日/i.test(q)) date = today;
  else if (weekday) {
    const day = "일월화수목금토".indexOf(weekday[2]),
      dow = new Date(today + "T00:00:00Z").getUTCDay();
    const monOffset = (dow + 6) % 7;
    date = addDays(
      today,
      ((day + 6) % 7) - monOffset + (weekday[1] === "다음" ? 7 : 0),
    );
    if (!weekday[1] && date < today) date = addDays(date, 7);
  }
  const dt = date && new Date(date + "T00:00:00Z");
  const past = !!date && date !== (previous.date || null) && !isNaN(dt) && date < today;
  if (
    date &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      isNaN(dt) ||
      dt.toISOString().slice(0, 10) !== date ||
      date < today)
  )
    date = null;
  const n = q.match(
    /(\d{1,3}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:명|인(?:\b|이|의)|people|persons|人)/i,
  );
  if (n)
    quantity =
      Number(n[1]) ||
      {
        한: 1,
        두: 2,
        세: 3,
        네: 4,
        다섯: 5,
        여섯: 6,
        일곱: 7,
        여덟: 8,
        아홉: 9,
        열: 10,
      }[n[1]] ||
      1;
  const tm = q.match(
    /(오전|오후)?\s*(\d{1,2})(?::(\d{2})|\s*시(?:\s*(\d{1,2})\s*분)?)/,
  );
  if (tm) {
    let hour = +tm[2];
    if (tm[1] === "오후" && hour < 12) hour += 12;
    if (tm[1] === "오전" && hour === 12) hour = 0;
    const mins = +(tm[3] || tm[4] || 0);
    if (hour < 24 && mins < 60)
      time =
        String(hour).padStart(2, "0") + ":" + String(mins).padStart(2, "0");
  }
  return {
    date,
    quantity: Math.max(1, Math.min(100, Number(quantity) || 1)),
    time,
    past,
  };
}
// AI에 한 번에 달라고 하는 장소 수의 한도.
const MAX_K = 30;
const langText = {
  ko: {
    found:
      "조건에 맞는 장소를 찾았어요.",
    none: "조건에 맞는 장소가 없어요.",
    closed: "온라인 예약은 준비 중이에요.",
    date: "예약 가능 시간을 확인하려면 방문 날짜를 선택해 주세요.",
    tripAsk: "일정을 짜려면 조금 더 알려 주세요.",
    edited: "일정을 고쳤어요.",
    removed: "뺀 곳: {목록}", more: " 외 {곳}곳", numbered: "{번호}번 {이름}", undone: "되돌렸어요.", remade: "처음부터 다시 짰어요.",
    editAsk: "일정을 어떻게 고칠지 알려 주세요.",
    trip: "일정 초안을 만들었어요.",
    tripNone: "이 조건으로는 넣을 곳을 찾지 못했어요.",
    pastDate: "지난 날짜라 날짜는 정하지 않았어요.",
    chat: "궁금한 여행지를 물어봐 주세요.",
    narrow: "바다, 한옥, 절처럼 가고 싶은 곳을 알려 주세요.",
    next: "이어서 찾은 곳이에요.",
    noMore: "더 찾은 곳이 없어요.",
    noPrice: "가격이 등록된 곳이 적어 싼 순서로는 못 찾아요.",
    care: "많이 힘드셨겠어요. 혼자 견디지 말고 지금 이야기를 나눠 보세요.\n자살예방 상담전화 109 (24시간)\n위급하면 119나 112로 전화해 주세요.",
    careLine: "힘드시면 자살예방 상담전화 109에서 24시간 이야기할 수 있어요.",
  },
  en: {
    found:
      "I found these registered listings.",
    none: "No matching listings. Please specify a location or interest.",
    closed: "Online booking is not open yet.",
    date: "Choose your visit date to check availability.",
    tripAsk: "Tell me a little more to plan your trip.",
    edited: "I updated the plan.",
    removed: "Removed: {목록}", more: " and {곳} more", numbered: "{번호}. {이름}", undone: "Restored the previous plan.", remade: "Planned again from the start.",
    editAsk: "Tell me how to change the plan.",
    trip: "Here is a draft itinerary.",
    tripNone: "I couldn't find places for these conditions.",
    pastDate: "That date has passed, so no date is set.",
    chat: "Ask me about places to visit in Korea.",
    narrow: "Tell me what you would like, such as the sea, a hanok or a temple.",
    next: "Here are more places.",
    noMore: "No more places found.",
    noPrice: "Few places list prices, so I can't sort by price.",
    care: "I'm sorry you're going through this. You don't have to face it alone.\nIn Korea, call 109, the suicide prevention hotline (24 hours).\nIn an emergency, call 119 or 112.",
    careLine: "If you're struggling, call 109, Korea's suicide prevention hotline (24 hours).",
  },
  ja: {
    found:
      "登録データから候補を見つけました。",
    none: "条件に合う登録情報がありません。地域や興味を指定してください。",
    closed: "オンライン予約は準備中です。",
    date: "空き時間を確認するには日付を選択してください。",
    tripAsk: "旅程を作るために、もう少し教えてください。",
    edited: "旅程を直しました。",
    removed: "外した場所: {목록}", more: " ほか{곳}か所", numbered: "{번호}番 {이름}", undone: "元に戻しました。", remade: "最初から作り直しました。",
    editAsk: "旅程をどう直すか教えてください。",
    trip: "旅程の下書きを作りました。",
    tripNone: "この条件では入れる場所が見つかりませんでした。",
    pastDate: "過ぎた日付なので、日付は決めていません。",
    chat: "行ってみたい場所を聞いてください。",
    narrow: "海、韓屋、お寺のように、行きたい場所を教えてください。",
    next: "続けて見つけた場所です。",
    noMore: "ほかには見つかりませんでした。",
    noPrice: "料金が登録された場所が少なく、安い順には探せません。",
    care: "とてもつらかったですね。ひとりで抱えず、今すぐ話してみてください。\n韓国の自殺予防相談電話 109（24時間）\n緊急のときは119か112に電話してください。",
    careLine: "つらいときは、韓国の自殺予防相談電話109で24時間話せます。",
  },
};
// 축제/공연은 기간이 있고 AI 검색 자료에 없어서 기존 검색이 답한다. 고른 분류와 질문의 말을 함께 본다.
const aboutEvents = (c) => c.category === FESTIVAL || FESTIVAL.split("/").some((w) => c.q.replace(/\s/g, "").includes(w));
// 음식점을 찾는 말. "식당 있는 한옥 숙소", "맛집 근처 산책"처럼 다른 곳을 꾸미는 말이면 뺀다.
const FOOD = /(?:맛집|식당|밥집)(?!(?:들|이|가|도|은|는)?\s*(?:근처|옆|주변|앞|가까|딸린|있는(?!지)|있고|많은|많고|에서|추천은|갈\s*때|랑|하고|과|와))/;
// 힘든 마음을 말했더라도 갈 곳이나 할 일을 묻는 말. 이때는 위로하는 문장을 답으로 내지 않는다. "통영 나전칠기 공방"처럼 이름만 적은 말도 묻는 것으로 본다.
const ASKS = /(?<!울|포기하|그만하|그만두)고\s*싶|러\s*(?:가|갈)|곳|데\s*(?:없|있)|뭐\s*하|할\s*만|체험|만들|더\s*(?:없|보|추천|알려)|언제|궁금|있(?:어|나|을까)요?\s*\?|want\s*to\s*(?:see|go|visit|make|try)|(?:見|行き|作り)たい|[가-힣](?<![다어아해네요음함지야나])[.!?~\s]*$/i;
// 장소를 찾는 말. 지역만 말한 대화("나 부산 사람이야")에 카드를 내지 않으려고 본다.
const SEEKING = /추천|알려|찾아|찾고|보여\s*줘|소개|구경|볼거리|놀거리|먹거리|즐길|어디|여행지|명소|코스|일정|당일치기|데이트|여행\s*(?:$|[?!.~]|가|갈|계획)|(?<!날씨)[은는도]\s*어때|뭐\s*먹(?:지|을)|놀러|갈까|가\s*고\s*싶|가\s*볼|갈\s*만한|뭐\s*(?:가\s*)?(?:있|하)|할\s*(?:거|것|만한)|(?:좋은|만한|있는|예쁜|조용한|유명한)\s*(?:곳|데)|recommend|suggest|find|show\s*me|where|places?\b|trip\b|things\s*to\s*do|おすすめ|教えて|探し|どこ/i;
// 고친 일정에 붙이는 말. 뺀 곳은 번호와 이름을 세 곳까지 적는다.
const SHOWN_REMOVED = 3;
function editedText(l, action, plan) {
  if (action === "plan_undo") return l.undone;
  if (action === "plan_reset") return l.remade;
  const gone = plan.removed || [];
  if (!gone.length) return l.edited;
  const list = gone.slice(0, SHOWN_REMOVED).map((x) => l.numbered.replace("{번호}", x.no).replace("{이름}", x.name)).join(", ");
  return l.removed.replace("{목록}", list) + (gone.length > SHOWN_REMOVED ? l.more.replace("{곳}", gone.length - SHOWN_REMOVED) : "");
}
// turn: 앞 질문을 이은 말일 때만 있다. seen은 이미 보여 준 곳, more는 더 달라고 한 말이다.
export async function answer(q, signal, onChunk, lang = "ko", input = {}, turn = null) {
  const l = langText[lang] || langText.ko,
    revision = tagRevision();
  // 장소 없이 말만 한다. talk는 화면이 "못 찾음"과 구분하는 표시다. 앞에서 본 장소와 예약 조건은 화면이 그대로 둔다.
  const say = (talk, text) => {
    onChunk({ type: "resources", items: [], plan: null, booking: null, talk, revision });
    onChunk({ type: "chunk", text });
    onChunk({ type: "done", mode: talk });
  };
  // 죽고 싶다고 직접 말하면 도움받을 곳을 알린다. 함께 물은 여행 질문은 그 말만 빼고 평소처럼 찾아 안내 아래에 붙인다.
  // 죽기로 결심했다거나 죽고 싶다며 높은 곳을 찾는 말에는 장소를 찾아 주지 않는다.
  if (hurting(q)) {
    const rest = risky(q) ? "" : withoutHurt(q), held = [];
    if (rest) await answer(rest, signal, (x) => held.push(x), lang, input);
    if (signal.aborted) return;
    const found = held.find((x) => x.type === "resources");
    if (!found?.items.length && !found?.plan) return say("care", l.care);
    found.care = l.careLine;
    return held.forEach((x) => onChunk(x));
  }
  // "더 없어?", "서울은?"처럼 앞 질문에 이어 묻는 말이면 온전한 질문으로 바꿔 찾는다. 일정을 되묻는 중이면 그 답으로 읽는다.
  const next = turn || input.context?.trip ? null : followUp(q, input.context?.asked, await metadata());
  if (next?.price) return say("chat", l.noPrice);
  if (next) {
    const { date, quantity, time } = readBooking(q, input.context);
    return answer(next.q, signal, onChunk, lang, { ...input, tags: next.tags, region: next.region, category: next.category, visit: next.visit,
      nearby: next.near ? input.nearby : undefined, context: { date, quantity, time } }, next);
  }
  const geo = input.nearby;
  const origin = geo ? point(geo.origin) : null;
  const radius = Number(geo?.km);
  if (geo && (!origin || !Number.isFinite(radius) || radius < .1 || radius > 50)) {
    onChunk({type:"resources",items:[],plan:null,booking:{date:null,quantity:1,time:null},revision});
    onChunk({type:"fallback",text:"먼저 위치를 설정해 주세요."});
    return;
  }
  const { past, ...state } = readBooking(q, input.context || {});
  // 일정을 짜 달라는 말은 추천 코스가 맡는다. 지역이나 기간이 빠졌으면 장소를 찾지 않고 되묻는다.
  // 방금 보여 준 초안이 있으면 그 초안을 고치는 말인지 먼저 본다. 지역부터 다시 묻지 않는다.
  const draft = !geo && input.context?.draft ? readDraft(input.context.draft, await catalogue(), input.hidden) : null;
  const named = draft ? mentions(q, await catalogue(), input.hidden) : null;
  const action = understand(q, draft, { renames: () => named.region || named.length });
  // 고치는 말에 다른 지역이나 기간이 들었으면 초안의 나머지를 이어 새로 짠다.
  const again = action?.action === "plan_new" ? [q, named.region ? "" : draft.region, named.length ? "" : titleOf(draft), "일정"].filter(Boolean).join(" ") : "";
  if (action && !again) {
    const items = await catalogue(), about = [draft.region, titleOf(draft), "일정"].join(" ");
    const edited = act(action, draft, items, { fresh: () => plan(about, items, { hidden: input.hidden, personal: input.personal, start: state.date }) });
    // 고친 초안에도 처음과 같은 출발일을 적는다. 제목과 일정에 담기는 날짜가 그대로다.
    onChunk({ type: "resources", items: [], plan: edited.ask ? edited : { ...edited, start: state.date }, booking: state, revision });
    onChunk({ type: "fallback", text: edited.ask ? l.editAsk : editedText(l, action.action, edited) });
    return onChunk({ type: "done", mode: "plan" });
  }
  const editAsk = (plan) => {
    onChunk({ type: "resources", items: [], plan, booking: state, revision });
    onChunk({ type: "fallback", text: l.editAsk });
    return onChunk({ type: "done", mode: "plan" });
  };
  // 고칠 초안이 화면에 없는데 번호로 고쳐 달라고 하면 장소를 찾지 않고 까닭을 말한다.
  if (!draft && !geo && editsByNumber(q)) return editAsk(noDraft());
  // 초안의 번호를 가리켰는데 고치는 말이 아니면("3번 어디야?") 먼저 평소처럼 답을 구한다.
  // 대화나 마음 이야기로 답했거나 장소를 찾았으면 그대로 내보내고, 찾은 곳이 없을 때만 초안을 고치는 법을 알려 준다.
  // 넣어 달라는 말처럼 아직 할 수 없는 고치기도 같다. 찾은 곳이 없으면 못 한다고 답한다. ("첨성대 넣어줘")
  const cannot = draft && !action && !input.plain ? understand(q, draft, { loose: true }) : null;
  if (draft && !action && !input.plain && (cannot || pointsAtDraft(q, draft))) {
    const held = [];
    await answer(q, signal, (x) => held.push(x), lang, { ...input, plain: true });
    if (signal.aborted) return;
    const first = held.find((x) => x.type === "resources");
    // 찾은 장소가 있으면 그대로 보여 준다. ("경주는 2번 가봤어 안 가본 곳 추천해줘")
    if (!first || first.talk || first.plan || first.items.length || held.some((x) => x.type === "invalidated")) return held.forEach((x) => onChunk(x));
    return editAsk(cannot ? act(cannot, draft, await catalogue()) : hint());
  }
  // 초안을 본 뒤 "2박 3일로", "부산으로 바꿀래"처럼 지역이나 기간만 말하면 그 초안의 부탁에 이어 읽는다.
  const shown = draft ? ["여행 일정", draft.region, titleOf(draft)].join(" ") : "";
  const prior = typeof input.context?.trip === "string" ? input.context.trip.slice(0, 1000) : shown;
  const trip = !geo && (again || isTrip(q) || isTrip(prior)) ? plan(again || q, await catalogue(), { hidden: input.hidden, prior, personal: input.personal, start: state.date }) : null;
  if (trip) {
    // 초안에 날짜를 보여 준다. 지난 날짜를 말했으면 정하지 않았다고 알린다.
    onChunk({ type: "resources", items: [], plan: trip.ask ? trip : { ...trip, start: state.date }, booking: state, revision });
    onChunk({ type: "fallback", text: (trip.ask ? l.tripAsk : trip.stops.length ? l.trip : l.tripNone) + (past ? " " + l.pastDate : "") });
    return onChunk({ type: "done", mode: "plan" });
  }
  const meta = await metadata();
  const contextId =
    typeof input.context?.placeId === "string" ? input.context.placeId : null;
  const follow =
    /예약해|예약\s*해|예약하고|예약할|book|reserve|予約|\d{1,2}:\d{2}|오후\s*\d|오전\s*\d|이\s*(?:공방|장소|곳)/i.test(
      q,
    ) && !!contextId;
  const current = contextId ? await getPlace(contextId) : null;
  let found;
  const geoQuery=geo?q.replace(/내\s*주변|현재\s*위치(?:에서)?|이\s*(?:장소|곳|공방)\s*(?:근처|주변)|\d+(?:\.\d+)?\s*km\s*(?:이내|반경)?|반경|가까운|근처|주변|\bnear\s*me\b|nearby|近く|周辺/gi," ").trim():q;
  const request = {
    q: !input.tags?.length && q === "등록된 전통문화 콘텐츠 추천해 줘" ? "" : geo&&/^(?:추천\s*해\s*줘|추천|찾아\s*줘|어디|있어\??|장소|콘텐츠|\s)*$/.test(geoQuery) ? "" : geoQuery,
    tags: Array.isArray(input.tags) ? input.tags : [],
    region: input.region || "전체",
    category: input.category || "전체",
    visit: input.visit || "전체",
  };
  if (
    !geo && current &&
    (request.region === "전체" ||
      current.region === request.region ||
      current.regionKeys.includes(request.region)) &&
    ((q.includes(current.name) && /대해 알려줘/.test(q)) ||
      ((follow || /대해 알려줘|이 장소|이 공방/.test(q)) &&
        !matchesQuery(q).length &&
        !meta.regions.some((r) => q.includes(r)) &&
        !meta.tags.some((t) => q.includes(t))))
  ) {
    found = { results: [current] };
  } else {
    found = await search(request);
    if (
      !found.results.length &&
      /여행\s*(?:계획|일정)|itinerary|旅行計画/.test(q)
    ) {
      const regions = matchesQuery(q);
      if (regions.length === 1)
        found = await search({ ...request, q: "", region: regions[0] });
    }
  }
  // 관심 없음은 추천에서만 뺀다. 이름을 직접 물었으면 답한다.
  const hidden = new Set(input.hidden);
  // 이어 물었으면 이미 보여 준 곳을, "다른 지역은?"이라고 했으면 앞에서 물은 지역도 뺀다.
  const seen = new Set(turn?.seen), fresh = (p) => !seen.has(p.id) && !turn?.away.some((x) => p.regionKeys?.includes(x));
  const usable = (rows) => rows.filter((p) => available(p) && fresh(p) && (!hidden.has(p.id) || p === current || q.includes(p.name)));
  found.results = usable(found.results);
  if (geo) found.results=found.results.filter(p=>p.id!==geo.exclude&&distance(origin,p)!==null&&distance(origin,p)<=radius*1000).sort((a,b)=>distance(origin,a)-distance(origin,b));
  // 추천에는 사진 있는 곳만 낸다. 이름으로 찾았거나 지금 보고 있는 곳은 둔다.
  const withPhoto = (rows) => pictured(rows, { keep: (p) => p.named || p === current || q.includes(p.name) });
  found.results = withPhoto(found.results);
  // 가까운 곳을 물었으면 거리 순서를 지킨다. 취향을 함께 물었을 때만 취향으로 다시 놓는다.
  if (input.personal?.enabled && input.personal.tags?.length && (!geo || /취향|taste|好み/i.test(q))) {
    const { vectors, query } = space(found.results),
      taste = query(input.personal.tags);
    found.results.sort(
      (a, b) =>
        (b.textBoost||0)-(a.textBoost||0) ||
        (b.matchPercent || 0) - (a.matchPercent || 0) ||
        (cosine(taste, vectors.get(b.id)) || 0) -
          (cosine(taste, vectors.get(a.id)) || 0),
    );
  }
  // 자연어 질문은 AI 검색을 먼저 쓰고, 모자란 자리는 위에서 찾은 순서로 채운다.
  // 내 주변, 고른 태그, 취향을 물은 질문, 예약과 보고 있는 장소에 대한 질문은 기존 검색이 답한다.
  let ranked = false, said = "";
  if (found.conditions && !aboutEvents(found.conditions) && !geo && !follow && request.q && !request.tags.length && !/취향|taste|好み/i.test(q)) {
    // 고른 분류가 없으면 질문에서 읽은 분류("공방 추천해 줘"의 공방)를 쓴다. AI에도 그 메뉴 안에서 찾게 하고, 답도 같은 분류만 쓴다.
    // 공방이나 전통놀이처럼 메뉴보다 좁은 분류면 넉넉히 받는다. 다섯 곳만 받으면 거르고 한두 곳만 남는다.
    // 전통놀이라는 말은 여기서만 분류로 읽는다. 검색창에서도 분류로 읽으면 놀이를 할 수 있는 박물관과 한옥이 빠진다.
    const { category: asked, q: words, region, tags } = found.conditions;
    const kind = asked !== "전체" ? asked : /전통\s*놀이/.test(words) ? "전통놀이" : FOOD.test(words) ? "음식" : asksStay(words) ? "숙소" : asked;
    const wanted = { ...found.conditions, category: kind }, group = kind === "전체" ? null : parentOf(kind);
    const ai = await aiSearch(q, { group, k: Math.min(MAX_K, (group && group !== kind ? MAX_K : 5) + seen.size) }, signal);
    if (signal.aborted) return;
    // AI는 부탁한 수를 채우려고 질문과 먼 곳까지 준다. 도자기나 한지 같은 공예를 물었으면 그 공예인 곳만 쓴다.
    // "도자기 마을 근처 맛집"처럼 식당과 숙소를 찾는 말의 공예는 조건으로 읽지 않는다.
    // 이어 물을수록 더 멀어지므로 그때는 다른 태그도 본다. 첫 질문에서 모든 태그를 보면 말뜻으로 찾은 곳까지 빠진다.
    const crafts = ai?.ids.length && group !== "음식" && group !== "숙소" ? craftsIn(words, await catalogue()) : [];
    const names = turn ? [...tags, ...relatedNames(tags)] : [];
    const onTopic = (p) => crafts.length ? madeOf(p, crafts) : !names.length || p.tags.some((x) => names.includes(x)) || textBoost(p, names.map(compact)) > 0;
    // 질문을 비우고 찾으므로 제외한 말과 방문 방식은 fits로 다시 거른다.
    const registered = async () =>
      withPhoto(usable((await search({ ...request, q: "", region, category: kind, tags })).results.filter((p) => fits(p, wanted))));
    // 여행 질문을 마음 이야기로 읽고 장소를 보내지 않았으면 질문의 핵심 낱말로 직접 찾는다. 마음만 털어놓은 말이면 AI의 말로 답한다.
    const lost = !!ai?.worried && (kind !== "전체" || tags.length > 0 || ASKS.test(q) || SEEKING.test(q));
    const near = lost ? withPhoto(usable(byWords(q, await catalogue()).filter((p) => fits(p, wanted)))) : [];
    if (near.length) {
      found.results = near;
    } else if (ai?.chat) {
      // "배고픈데 전주 맛집"처럼 장소를 찾는 말을 AI가 대화로 읽을 때가 있다. 분류나 태그를 말했으면 등록된 곳에서 찾는다.
      // 지역만 말했으면 찾는 말이 함께 있거나 지역 이름만 적었을 때 찾는다.
      const places = kind !== "전체" || tags.length > 0 || (region !== "전체" && (SEEKING.test(q) || !/\s/.test(q.trim())));
      if (places && (kind !== asked || !found.results.length)) found.results = await registered();
      // 갈 곳을 물었는데 찾을 낱말이 없으면 위로하지 않고 어떤 곳이 좋은지 묻는다.
      if (!found.results.length || !(places || lost)) return say("chat", turn?.more ? l.noMore : lost ? l.narrow : ai.text || l.chat);
    } else if (ai?.ids.length) {
      if (crafts.length) found.results = found.results.filter(onTopic);
      // 대화라고 답했으면 장소가 함께 와도 쓰지 않는다. 약속한 형식에서 대화의 results는 비어 있다.
      // 답을 기다리는 사이 숨긴 곳이 있을 수 있어 공개 목록을 다시 읽는다.
      const open = new Map((await catalogue()).map((p) => [p.id, p])),
        local = new Map(found.results.map((p) => [p.id, p]));
      const best = ai.ids.map((id) => open.get(id)).filter((p) => p && available(p) && !hidden.has(p.id) && fresh(p) && fits(p, wanted) && onTopic(p)).map((p) => local.get(p.id) || p);
      if (best.length) {
        const first = new Set(best.map((p) => p.id));
        found.results = [...best, ...found.results.filter((p) => !first.has(p.id) && (kind === asked || fits(p, wanted)))];
        ranked = true;
        said = ai.text;
      } else if (kind !== asked) {
        // AI가 다른 분류만 주었다. 섞인 결과 대신 물어본 분류에서 찾는다.
        found.results = await registered();
      }
      // AI도 기존 검색도 그 공예를 못 찾았으면 등록된 곳에서 직접 찾는다. 있는 공방을 없다고 답하지 않는다.
      if (crafts.length && !found.results.length) found.results = withPhoto(usable(placesOf(await catalogue(), crafts).filter((p) => fits(p, wanted))));
    }
  }
  const items = [];
  for (const p of found.results.slice(0, 5)) {
    const offer = offerFor(p);
    let times = [];
    if (offer && state.date) {
      try {
        times = (await (mode==="mysql"?sqlBooking.slots:slots)(p.id, state.date)).map(
          ({ time, remaining, capacity }) => ({ time, remaining, capacity }),
        );
      } catch {}
    }
    items.push({
      rating: p.rating,
      group: p.group,
      cover: p.cover,
      photoCredits: p.photoCredits?.filter(x=>x.url===p.cover),
      ...(p.hideCraftArt ? { hideCraftArt: true } : {}),
      id: p.id,
      name: p.name,
      region: p.region,
      category: p.category,
      lat:p.lat??null,lng:p.lng??null,displayPrice:p.displayPrice??null,
      image: p.image,
      description: p.description,
      tags: p.displayTags ?? p.tags,
      reason: p.reason,
      ...(geo?{distanceMeters:Math.round(distance(origin,p))}:{}),
      demo: p.demo,
      offer: offer
        ? {
            type: offer.type,
            unitPrice: offer.unitPrice,
            minMinutes: offer.minMinutes,
            maxMinutes: offer.maxMinutes,
          }
        : null,
      slots: times,
    });
  }
  if (signal.aborted) return;
  if(tagRevision()!==revision) return onChunk({type:"invalidated",text:"태그 정보가 변경되었습니다. 다시 검색해 주세요."});
  onChunk({
    type: "resources",
    items,
    plan: null,
    booking: state,
    // 화면이 들고 있다가 다음 질문과 함께 보낸다. "더 없어?"는 이 질문으로 다시 찾고 seen을 뺀다. 못 알아들은 말이면 앞 질문을 그대로 둔다.
    asked: follow || (!items.length && found.conditions?.unparsed) ? input.context?.asked : { q, seen: [...seen, ...items.map((p) => p.id)], tags: request.tags, region: input.region, category: input.category, visit: input.visit, near: !!geo, away: turn?.away },
    revision,
  });
  const fallback = () =>
    onChunk({
      type: ranked ? "chunk" : "fallback",
      text: `${geo?`설정한 위치 반경 ${radius}km(직선거리) 기준입니다. `:""}${items.length ? (turn?.more ? l.next : said || l.found) : turn?.more ? l.noMore : l.none}${items.some((i) => i.offer) && !state.date ? "\n" + l.date : ""}${!bookingOpen() && /예약|book|reserv|予約/i.test(q) ? "\n" + l.closed : ""}`,
    });
  fallback();
  onChunk({type:"done",mode:ranked ? "embedding" : "fallback"});
}
