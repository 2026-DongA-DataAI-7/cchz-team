import "../../../scripts/local-env.js";
import {gzip,brotliCompress,constants} from "node:zlib";
import * as sqlBooking from "./infrastructure/booking.js";
const mysqlMode=()=>mode==="mysql";
const priced=items=>mysqlMode()?sqlBooking.decorate(items):items.map(reservations.withPrice);
const bookings=owner=>mysqlMode()?sqlBooking.list(owner):reservations.list(owner);
import {startWeekly} from "./modules/insights/weekly.js";
import {popularity,startRanking,guestCookie,guestOf} from "./modules/tags/popularity.js";
import { locationStatus } from "./modules/location/index.js";
import {
  expose,
  outcome,
  samples,
  eraseSamples,
  personal,
  begin,
  end,
} from "./modules/recommend/observations.js";
import { send } from "./modules/notifications/events.js";
import { feed } from "./modules/recommend/feed.js";
import { gate, perMinute, validateFeed } from "./modules/recommend/guard.js";
import * as hidden from "./modules/activity/hidden.js";
import * as areas from "./modules/activity/areas.js";
import { choose, refit } from "./modules/activity/showcase.js";
import { clear as clearTickets } from "./modules/support/index.js";
import { createHash, randomBytes } from "node:crypto";
import { route } from "./routes.js";
import { erase } from "./modules/reviews/index.js";
import * as tags from "./modules/tags/index.js";
import * as reservations from "./modules/reservation/index.js";
import { bookingOpen } from "./modules/reservation/settings.js";
import * as prefs from "./modules/activity/preferences.js";
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { connect, mode } from "./infrastructure/db.js";
import { commit, request, restore, settle, startSaving } from "./infrastructure/kept.js";
import { loadPlaces, places, watchPlaces } from "./infrastructure/places.js";
import { readPhoto, sweepPhotos } from "./infrastructure/tables/photos.js";
import { loadOffers, startBooking } from "./infrastructure/shop-booking.js";
import { learnRegions } from "./modules/tags/regions.js";
import { snapshot } from "./infrastructure/snapshot.js";
import * as content from "./modules/content/index.js";
import { search } from "./modules/search/index.js";
import * as identity from "./modules/identity/index.js";
import * as activity from "./modules/activity/index.js";
import { promotions } from "./modules/promotion/index.js";
import { answer } from "./modules/assistant/index.js";
import { festivalPhoto } from "./modules/content/festivals.js";
import { isEnded } from "../../web/src/shared/festival.js";
import { pictured } from "../../web/src/shared/placePolicy.js";
const memberFeeds=perMinute(30), guestFeeds=perMinute(Number(process.env.FEED_GUEST_LIMIT)||120), feedSlot=gate();
// Searching scans the whole catalogue, so it has its own limits.
const memberSearches=perMinute(60), guestSearches=perMinute(Number(process.env.SEARCH_GUEST_LIMIT)||240), searchSlot=gate();
const searchLimit=req=>{
  const u=identity.user(req);
  if(u)memberSearches(u.id);else guestSearches(req.socket.remoteAddress);
  return u?.id||"ip:"+req.socket.remoteAddress;
};
const root = fileURLToPath(new URL("../../../", import.meta.url));
const dist = process.argv.includes("--dist");
const web = resolve(root, dist ? "dist" : "apps/web");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
// 장소 목록은 커서 압축한 결과를 태그와 함께 하나씩 둔다. 목록이 바뀌면 태그가 달라져 다시 압축한다.
const packed=new Map();
const pack={
  br:data=>new Promise((ok,no)=>brotliCompress(data,{params:{[constants.BROTLI_PARAM_QUALITY]:4}},(e,b)=>e?no(e):ok(b))),
  gzip:data=>new Promise((ok,no)=>gzip(data,{level:6},(e,b)=>e?no(e):ok(b))),
};
function packedList(tag,encoding,data){
  if(packed.get(encoding)?.tag!==tag){
    const body=pack[encoding](data);
    packed.set(encoding,{tag,body});
    body.catch(()=>{if(packed.get(encoding)?.body===body)packed.delete(encoding);});
  }
  return packed.get(encoding).body;
}
// 보낼 수 있는 방식 가운데 받는 쪽이 가장 원하는 것을 고른다. 선호도가 같으면 앞의 것이다.
// 이름으로 적은 값이 *보다 먼저고, q=0은 받지 않겠다는 뜻이다. 모두 거부하면 undefined다.
// identity(압축 안 함)는 적지 않아도 받을 수 있지만, 적은 방식보다는 뒤다.
const negotiate=(header="",offers)=>{
  const rates=new Map(header.toLowerCase().split(",").map(part=>{
    const [name,...rest]=part.split(";").map(x=>x.trim()),q=rest.find(x=>x.startsWith("q="));
    return [name,q?Number(q.slice(2))||0:1];
  }));
  const rate=name=>rates.get(name)??(name==="identity"?rates.get("*")===0?0:1e-6:rates.get("*")??0);
  const best=Math.max(...offers.map(rate));
  return best>0?offers.find(name=>rate(name)===best):undefined;
};
// 바꾼 내용을 DB에 저장한 뒤에 성공을 알린다. 저장하지 못했으면 실패로 답한다.
const json = async (res, obj, status = 200) => {
  if(status<400&&!["GET","HEAD"].includes(res.req?.method))try{await settle();}
  catch(e){
    res.removeHeader("Set-Cookie");
    return reply(res,{error:e.message},e.status||503);
  }
  return reply(res,obj,status);
};
// 예약과 취소는 이미 저장됐다. 뒤따르는 알림을 저장하지 못해도 실패로 답하지 않는다.
const booked = async (res, obj) => {await commit().catch(()=>{});return reply(res,obj);};
// 장소 목록의 번호. 관리자와 사업자가 장소나 태그를 고치면 바뀐다.
// 화면에는 회차의 시각과 자리만 보낸다.
const publicSlot = ({ time, remaining, capacity }) => ({ time, remaining, capacity });
const listVersion = () => tags.tagRevision() + "/" + tags.contentRevision();
// 장소 정보를 이미 가진 화면에는 검색이 붙인 값과 자주 바뀌는 예약 정보만 보낸다. 화면이 보낸 번호가 지금 번호와 다르면 옛 목록이므로 전체를 보낸다.
const slimRow = ({ id, matchPercent, matchedTags, relatedTags, similarity, textBoost, named, price, priceUnit, experienceMinutes, nextSlot }) =>
  ({ id, matchPercent, matchedTags, relatedTags, similarity, textBoost, named, price, priceUnit, experienceMinutes, nextSlot });
const reply = (res, obj, status = 200) => {
  const list=status===200&&res.req?.url==="/api/catalogue";
  const packs=["/api/catalogue","/api/search","/api/feed"].includes(res.req?.url);
  const encoding=packs?negotiate(res.req.headers["accept-encoding"],[...(list?["br"]:[]),"gzip","identity"]):"identity";
  if(!encoding&&status===200)return reply(res,{error:"받을 수 있는 압축 방식이 없어요."},406);
  const compress=!!encoding&&encoding!=="identity";
  const headers={
    ...(packs?{Vary:"Accept-Encoding"}:{}),
    ...(compress?{"Content-Encoding":encoding}:{}),
    "Content-Type": mime[".json"],
    "Cache-Control": "no-store",
  };
  // Photo-rich posts belong on detail pages, never inline every post in lists.
  const lists=["/api/catalogue","/api/search","/api/feed"];
  const compact=lists.includes(res.req?.url?.split("?")[0]);
  const data=JSON.stringify(obj,compact?(key,value)=>key==="blocks"?undefined:value:undefined);
  // The tag covers price, availability and visibility, so an unchanged tag means an unchanged list.
  // The browser still asks every time. Only the transfer is skipped.
  if(status===200&&res.req?.url==="/api/catalogue"){
    headers["Cache-Control"]="private, no-cache";
    headers.ETag=`W/"${createHash("sha1").update(data).digest("base64url")}"`;
    if(res.req.headers["if-none-match"]===headers.ETag){
      delete headers["Content-Encoding"];delete headers["Content-Type"];
      res.writeHead(304,headers);
      return res.end();
    }
  }
  res.writeHead(status,headers);
  if(compress&&list)packedList(headers.ETag,encoding,data).then(b=>res.end(b),()=>res.destroy());
  else if(compress)gzip(data,{level:1},(e,b)=>e?res.destroy():res.end(b));
  else res.end(data);
};
async function body(req) {
  req.setEncoding("utf8");
  const feedBody=req.url==="/api/feed";
  let s = "",bytes=0;
  for await (const chunk of req) {
    s += chunk;
    if(feedBody)bytes+=Buffer.byteLength(chunk);
    if (
      (feedBody?bytes:s.length) >
      (["/api/reviews", "/api/partner/entry","/api/partner/store","/api/admin/banners","/api/admin/festivals","/api/plans"].includes(req.url)
        ? req.url === "/api/reviews"
          ? 8500000
          : 24000000
        : feedBody ? 512000 : 64000)
    )
      identity.fail("요청이 너무 큽니다.", 413);
  }
  let value;
  try {
    value=JSON.parse(s || "{}");
  } catch {}
  // Every route reads named fields, so null, arrays and plain values are never valid.
  if(!value||typeof value!=="object"||Array.isArray(value))identity.fail("JSON 요청 형식 오류");
  // The account may have been withdrawn while the body was still arriving.
  const sender=personal.getStore();
  if(sender?.started && sender.owner()!==sender.started)identity.fail("로그인이 필요합니다.",401);
  return value;
}
function cookie(res, token = "") {
  res.setHeader(
    "Set-Cookie",
    `nadeuri_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? 28800 : 0}`,
  );
}
async function bookingOwner(req) {
  // 회원 화면에서 로그인이 풀렸거나 계정이 바뀌었으면 비회원 예약을 대신 보여 주지 않는다.
  const shown = identity.shownMember(req), member = shown && shown !== "guest" || identity.switched(req);
  const u = member ? identity.requireUser(req) : identity.user(req);
  if(mysqlMode()&&!u)identity.fail("회원 로그인이 필요합니다.",401);
  const id = u?.id || reservations.guestOwner(req);
  if (!id) identity.fail("회원 또는 비회원 인증이 필요합니다.", 401);
  return id;
}
// Only an explicit "on" is consent. A missing or unknown value is not.
// 변경 번호는 머리말로 보낸다. 본문 모양은 그대로다.
const withRevision=(res,{revision,...value})=>{res.setHeader("X-Consent-Revision",revision);return json(res,value);};
export const handler=(req,res)=>{
  const owner=()=>identity.user(req)?.id;
  return personal.run({on:req.headers["x-personalization"]==="on"&&!identity.switched(req),owner,started:owner()},()=>request(()=>handle(req,res)));
};
async function handle(req, res) {
  try {
    let u,hostname,originHost,serviceHost;
    try {
      u=new URL(req.url,"http://localhost");
      if(!req.headers.host||/[^a-zA-Z0-9.:[\]-]/.test(req.headers.host))throw Error();
      hostname=new URL("http://"+req.headers.host).hostname;
      if(req.headers.origin)originHost=new URL(req.headers.origin).host;
      if(process.env.SERVICE_URL)serviceHost=new URL(process.env.SERVICE_URL).hostname;
    } catch {return json(res,{error:"잘못된 요청입니다."},400);}
    if(identity.localAccounts && (!["127.0.0.1","localhost","[::1]"].includes(hostname) ||
      !["127.0.0.1","::1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress) ||
      Object.keys(req.headers).some(k=>/^(forwarded$|x-forwarded-|x-real-ip$)/.test(k))))
      return json(res,{error:"접근 권한이 없습니다."},403);
    const
      p = u.pathname,
      m = req.method;
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (["/admin", "/partner", "/admin/", "/partner/"].includes(p)) {
      const area = p.split("/")[1],
        allowed = area === "admin" ? ["root", "admin"] : ["partner"];
      const file = allowed.includes(identity.user(req)?.role)
        ? "private"
        : "login";
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      return res.end(
        (await readFile(resolve(web, "index.html"), "utf8")).replace(
          "/src/app/main.js",
          file === "private" ? "/" + area + "/main.js" : "/src/app/access.js",
        ),
      );
    }
    // 휴대폰 인증만 하는 작은 창. 회원 확인은 인증 요청을 받을 때 한다.
    if (p === "/phone" && ["GET", "HEAD"].includes(m)) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end((await readFile(resolve(web, "index.html"), "utf8")).replace("/src/app/main.js", "/src/app/phoneWindow.js"));
    }
    if (/^\/(admin|partner)\/[a-z]+\.js$/.test(p)) {
      const [, area, file] = p.split("/");
      identity.role(req, area);
      const code = await readFile(
        file === "console.js"
          ? resolve(root, "shared", file)
          : resolve(root, "apps", area, file),
        "utf8",
      );
      res.writeHead(200, {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": "no-store",
      });
      return res.end(code);
    }
    if (p==="/maps-sdk.js") {
      const key=process.env.KAKAO_JS_KEY?.trim();
      if(!key || key===process.env.KAKAO_REST_KEY?.trim()){
        res.writeHead(404,{"Cache-Control":"no-store"});
        return res.end();
      }
      const src=new URL("https://dapi.kakao.com/v2/maps/sdk.js");
      src.search=new URLSearchParams({autoload:"false",libraries:"clusterer",appkey:key});
      // The SDK reads its own script URL. Give the loader the public URL before insertion.
      res.setHeader("Cache-Control","no-store");
      if(m==="HEAD")res.writeHead(204,{"X-Map-Script":src.href});
      else res.writeHead(302,{Location:src.href});
      return res.end();
    }
    if (p.startsWith("/api/")) {
      if (
        ![
          "127.0.0.1",
          "localhost",
          "[::1]",
          ...(process.env.SERVICE_URL
            ? [serviceHost]
            : []),
        ].includes(hostname)
      )
        identity.fail("허용되지 않은 호스트", 403);
      if (
        m === "POST" &&
        !/^application\/json(?:;|$)/i.test(req.headers["content-type"] || "")
      )
        identity.fail("JSON 요청이 필요합니다.", 415);
      if (
        req.headers["sec-fetch-site"] === "cross-site" &&
        !["GET", "HEAD"].includes(m)
      )
        identity.fail("외부 요청 거부", 403);
      if (!["GET", "HEAD"].includes(m) && req.headers.origin) {
        const origin = {host:originHost};
        if (origin.host !== req.headers.host)
          identity.fail("Cross-origin request blocked", 403);
      }
      if (p === "/api/status" && m === "GET") {
        return json(res, {
          mapKey: process.env.KAKAO_JS_KEY?.trim() ? "/maps-sdk.js" : "",
          location: locationStatus(),
          mode,
          booking: bookingOpen(),
          ...(await content.metadata()),
          snapshotVersion: snapshot().version,
          assistant: "internal search",
          demoNotice:
            "영업 여부는 방문 전에 확인해 주세요.",
        });
      }
      if (p === "/api/tags" && m === "GET") return json(res, tags.publicTags());
      // 태그를 켠 횟수. 셌는지는 알리지 않는다. 다른 사이트의 요청은 위에서 이미 거절했다.
      if (p === "/api/tags/select" && m === "POST") {
        const { id } = await body(req), member = identity.user(req)?.id, shown = identity.shownMember(req);
        // 다른 탭에서 계정을 바꾸거나 로그아웃한 화면의 선택은 누구의 것으로도 세지 않는다.
        if (shown && shown !== member) return json(res, { ok: true });
        let guest = member ? null : guestOf(req);
        if (!member && !guest) {
          const made = guestCookie();
          guest = made.value;
          res.setHeader("Set-Cookie", made.header);
        }
        popularity.count({ tag: tags.countable(id), member, guest, ip: req.socket.remoteAddress });
        // 집계를 저장하지 못해도 태그 선택은 그대로 된다.
        return reply(res, { ok: true });
      }
      if (p.startsWith("/api/festivals/photo/") && m === "GET") {
        const id = p.slice(21), open = festivalPhoto(id);
        const image = open || (["admin", "root"].includes(identity.user(req)?.role) ? festivalPhoto(id, true) : null);
        if (!image) identity.fail("콘텐츠 없음", 404);
        // 사진을 바꾸면 주소의 v가 바뀐다. 삭제한 사진이 오래 남지 않게 짧게만 저장한다. 관리자만 보는 공개 전 사진은 저장하지 않는다.
        res.writeHead(200, { "Content-Type": mime[".jpg"], "Cache-Control": open ? "private, max-age=300" : "no-store" });
        return res.end(image);
      }
      if (p.startsWith("/api/photo/") && m === "GET") {
        const image = await readPhoto(p.slice(11));
        if (!image) identity.fail("콘텐츠 없음", 404);
        // 주소가 사진 내용에서 나오므로 같은 주소의 사진은 바뀌지 않는다.
        res.writeHead(200, { "Content-Type": mime[".jpg"], "Cache-Control": "private, max-age=86400" });
        return res.end(image);
      }
      const extra = await route(req, u, body);
      if (extra !== undefined) return json(res, extra);
      if (p === "/api/catalogue" && m === "GET") {
        // 번호를 목록보다 먼저 읽는다. 그사이 장소를 고쳤으면 화면이 옛 목록으로 보고 다시 읽는다.
        res.setHeader("X-List-Version", listVersion());
        return json(res, await priced(await content.catalogue()));
      }
      if (p === "/api/feed/export" && m === "GET")
        return json(res, samples(identity.requireUser(req).id));
      if(p==="/api/activity"&&m==="POST"){
        const user=identity.user(req), b=await body(req);
        if(!["view","click","plan_add"].includes(b?.action)||!await content.getPlace(b.id))identity.fail("잘못된 활동입니다.");
        if(user&&(await prefs.preferences(user.id)).enabled)outcome(user.id,b.id,b.action);
        return json(res,{ok:true});
      }
      if (p === "/api/feedback" && m === "POST") {
        const u = identity.requireUser(req),
          b = await body(req);
        if (b.hidden === true) {
          await hidden.hidePlaces(u.id, [b.id]);
          outcome(u.id, b.id, "not_interested");
        } else await hidden.showPlace(u.id, b.id);
        return json(res, { ok: true });
      }
      if (p === "/api/hidden" && ["GET","POST","DELETE"].includes(m)) {
        const {id}=identity.requireUser(req);
        if(m==="POST")await hidden.hidePlaces(id,(await body(req)).ids);
        if(m==="DELETE")await hidden.showAll(id);
        return json(res,await hidden.hiddenPlaces(id));
      }
      if (p === "/api/areas" && ["GET","POST","DELETE"].includes(m)) {
        const {id}=identity.requireUser(req);
        if(m==="POST")await areas.openArea(id,(await body(req)).key);
        if(m==="DELETE"){
          identity.throttle(req,p);
          await areas.clearPreview(id);
        }
        const keys=await areas.openedAreas(id);
        refit(id,keys);
        return json(res,keys);
      }
      if (p === "/api/showcase" && m === "POST") {
        const {id}=identity.requireUser(req);
        return json(res,await choose(id,await body(req)));
      }
      if (p === "/api/feed" && m === "POST") {
        const u = identity.user(req);
        if(u)memberFeeds(u.id);else guestFeeds(req.socket.remoteAddress);
        const input = validateFeed(await body(req));
        // Storage reads are inside the slot too, so waiting requests hold no database connection.
        const sender = personal.getStore(), run = u && begin(u.id);
        const result = await feedSlot(u?.id||req.socket.remoteAddress, async () => {
          if(res.destroyed)return null;
          if(!sender.on)input.enabled=false;
          if (u) {
            if(sender.owner()!==u.id)identity.fail("로그인이 필요합니다.",401);
            const [pref,favs,hide] = await Promise.all([
              prefs.preferences(u.id), activity.favorites(u.id), hidden.hiddenPlaces(u.id)]);
            Object.assign(input, {
              enabled: pref.enabled && sender.on,
              tags: pref.tags,
              tagIds: [],
              // The feed reads favorites oldest first. SQL returns the newest first.
              favs: mode==="mysql"?favs.reverse():favs,
              // An older page still sends its own list.
              hidden: [...(input.hidden||[]),...hide],
            });
          }
          return feed(input, u ? await bookings(u.id) : []);
        }, u ? 4 : 11) // Guests behind one address share its allowance.
          .finally(()=>{if(run)end(u.id,run);});
        if(!result)return;
        if (run && input.enabled !== false && expose(u.id, result, run)) {
          if (
            result.theme &&
            result.tagIds.length &&
            result.analysis.find((x) => x.id === result.theme.id)?.matches
              .length
          )
            send(
              u.id,
              "recommend",
              "rec:" + result.theme.id + ":" + result.tagIds.join(","),
              "취향에 맞는 곳 · " + result.theme.tag,
              { page: "place", id: result.theme.id },
            );
        }
        // Screens ask for the short form. The full analysis remains the default response.
        if(input.summary===true){
          const {sections,theme,plan}=result;
          return json(res,{sections,theme,plan});
        }
        return json(res, result);
      }
      if (p === "/api/search" && m === "POST") {
        const owner = searchLimit(req), input = await body(req);
        const r = await searchSlot(owner, () => search(input), 11);
        // The map already holds the place list. It only needs to know which places match.
        if (input.idsOnly === true) {
          const named = r.results.filter((x) => x.named).map((x) => x.id);
          return json(res, { ids: r.results.map((x) => x.id), ...(named.length ? { named } : {}) });
        }
        const results = await priced(r.results);
        return json(res, {
          ...r,
          // 찾고 난 뒤의 번호로 견준다. 찾는 동안 장소를 고쳤어도 옛 목록과 섞이지 않는다.
          ...(input.slim === listVersion() ? { slim: true, results: results.map(slimRow) } : { results }),
          promotions: await priced(promotions(r.results)),
        });
      }
      // A saved plan may hold places that closed later. Only those are described here.
      if (p === "/api/places/closed" && m === "POST") {
        searchLimit(req);
        const { ids } = await body(req);
        if (!Array.isArray(ids) || ids.length > 500 || ids.some((id) => typeof id !== "string" || id.length > 100))
          identity.fail("잘못된 요청입니다.");
        return json(res, { places: await content.closedPlaces(ids) });
      }
      if (p.startsWith("/api/places/") && m === "GET") {
        const id=decodeURIComponent(p.split("/").at(-1));
        const all=await content.catalogue();
        const place = mode==="mysql"&&all.find(x=>x.id===id)||await content.getPlace(id);
        if (!place) identity.fail("콘텐츠 없음", 404);
        const viewer=identity.user(req);if(viewer&&(await prefs.preferences(viewer.id)).enabled)outcome(viewer.id,place.id,"view");
        const related = pictured(all
          .filter((x) => x.id !== place.id && x.region === place.region && !isEnded(x)))
          .slice(0, 4);
        return json(res, {
          place,
          related,
          offer: mode === "demo" ? reservations.offerFor(place) : await sqlBooking.details(place.id),
        });
      }
      const device = req.headers.cookie?.match(
        /(?:^|; *)nadeuri_device=([0-9a-f]{64})(?:;|$)/,
      )?.[1];
      if (p === "/api/register" && m === "POST") {
        const code = device || randomBytes(32).toString("hex");
        const result = identity.register(
          await body(req),
          req.socket.localPort,
          code,
        );
        res.setHeader(
          "Set-Cookie",
          "nadeuri_device=" + code + "; HttpOnly; SameSite=Strict; Path=/",
        );
        return json(res, result, 201);
      }
      if (p === "/api/login" && m === "POST") {
        const r = await identity.login(await body(req));
        cookie(res, r.token);
        return json(res, r.user);
      }
      if (p === "/api/logout" && m === "POST") {
        await identity.logout(req);
        cookie(res);
        return json(res, { ok: true });
      }
      if (p === "/api/me" && m === "GET")
        return json(res, { user: identity.signedIn(req) });
      if (p === "/api/me" && m === "DELETE") {
        const id = await identity.removeAccount(req);
        erase(id);
        eraseSamples(id);
        clearTickets(id);
        activity.clearDemo(id);
        prefs.clearPreferences(id);
        hidden.clearHidden(id);
        areas.forgetAreas(id);
        reservations.clear(id);
        cookie(res);
        return json(res, { ok: true });
      }
      if (p === "/api/favorites" && m === "GET") {
        const user = await identity.requireUser(req);
        return json(res, await activity.favorites(user.id));
      }
      if (p === "/api/favorites" && m === "POST") {
        const user = await identity.requireUser(req),
          b = await body(req);
        const before = await activity.favorites(user.id);
        const saved = await activity.setFavorite(user.id, b.id, b.on === true);
        if (before.includes(b.id) !== saved.includes(b.id))
          outcome(user.id, b.id, b.on ? "favorite" : "unfavorite");
        return json(res, saved);
      }
      if (p === "/api/recovery/request" && m === "POST")
        return json(res, identity.requestRecovery(await body(req), device));
      if (p === "/api/recovery/finish" && m === "POST")
        return json(res, identity.finishRecovery(await body(req)));
      if (p === "/api/preferences" && m === "GET")
        return withRevision(res, await prefs.preferences((await identity.requireUser(req)).id));
      if (p === "/api/preferences" && m === "POST") {
        const { id } = identity.requireUser(req),
          value = await prefs.saveTags(id, await body(req));
        return withRevision(res, value);
      }
      if (p === "/api/preferences/consent" && m === "POST") {
        const { id } = identity.requireUser(req),
          value = await prefs.saveConsent(id, await body(req));
        if (!value.enabled) eraseSamples(id);
        return withRevision(res, value);
      }
      if (p === "/api/guest/request" && m === "POST")
        return json(res, reservations.guestChallenge((await body(req)).email));
      if (p === "/api/guest/verify" && m === "POST")
        return json(res, reservations.guestVerify(await body(req)));
      if (p === "/api/transactions" && m === "GET")
        return json(res, await bookings(await bookingOwner(req)));
      if (p === "/api/booking/hold" && m === "POST")
        return json(
          res,
          await (mysqlMode()?sqlBooking.hold:reservations.reserve)(await bookingOwner(req), await body(req)),
          201,
        );
      if (p === "/api/booking/pay" && m === "POST")
        return booked(
          res,
          mysqlMode()?await sqlBooking.change(await bookingOwner(req),(await body(req)).id,"pay"):reservations.pay(await bookingOwner(req), (await body(req)).id),
        );
      if (p === "/api/booking/release" && m === "POST")
        return json(
          res,
          mysqlMode()?await sqlBooking.change(await bookingOwner(req),(await body(req)).id,"release"):reservations.release(await bookingOwner(req), (await body(req)).id),
        );
      if (p === "/api/transactions/action" && m === "POST") {
        const owner = await bookingOwner(req),
          b = await body(req);
        return booked(
          res,
          mysqlMode()?await sqlBooking.change(owner,b.id,b.action==="cancel"?"cancel":"invalid",b.reason):reservations.transition(owner, b.id, b.action, b.reason),
        );
      }
      if (p === "/api/booking/availability" && m === "GET") {
        if(mysqlMode()){
          const id=u.searchParams.get("id");
          return json(res,{offer:await sqlBooking.details(id),slots:await sqlBooking.slots(id,u.searchParams.get("date"))});
        }
        const { offer, slots } = await reservations.partnerDay(
          u.searchParams.get("id"),
          u.searchParams.get("date"),
        );
        // 더는 예약을 받지 않는 곳의 남은 기록은 사업자만 본다.
        if (offer.readonly) identity.fail("예약 가능한 시연 상품이 아닙니다.", 404);
        return json(res, {
          offer,
          slots: slots.map(publicSlot),
        });
      }
      if (p === "/api/slots" && m === "GET") {
        return json(
          res,
          (
            await (mysqlMode()?sqlBooking.slots:reservations.slots)(
              u.searchParams.get("id"),
              u.searchParams.get("date"),
            )
          ).map(publicSlot),
        );
      }
      if (p === "/api/assistant" && m === "POST") {
        const b = await body(req);
        if (typeof b.q !== "string" || !b.q.trim() || b.q.length > 1000)
          identity.fail("질문을 1~1000자로 입력하세요.");
        const controller = new AbortController();
        res.on("close", () => controller.abort());
        const timer = setTimeout(() => controller.abort(), 90000);
        const member=identity.user(req);
        const sse=req.headers.accept?.includes("text/event-stream");
        res.writeHead(200, {
          "Content-Type": sse?"text/event-stream; charset=utf-8":"application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store",
        });
        try {
          await answer(
            b.q,
            controller.signal,
            (x) => {
              if (!res.destroyed) res.write(sse?"data: "+JSON.stringify(x)+"\n\n":JSON.stringify(x)+"\n");
            },
            b.lang,
            {
              ...b,
              hidden: [...(Array.isArray(b.hidden) ? b.hidden : []), ...(member ? await hidden.hiddenPlaces(member.id) : [])],
              personal: member && identity.user(req) && personal.getStore().on
                ? { ...(await prefs.preferences(member.id)), favs: await activity.favorites(member.id) }
                : null,
            },
          );
        } finally {
          clearTimeout(timer);
          res.end();
        }
        return;
      }
      return json(res, { error: "API 없음" }, 404);
    }
    let local =
      p === "/" || /^\/place\/[a-zA-Z0-9_-]+$/.test(p)
        ? "index.html"
        : decodeURIComponent(p.slice(1));
    if (!dist && (local.startsWith("assets/") || local.startsWith("vendor/")))
      local = "public/" + local;
    const path = resolve(web, local);
    if (!path.startsWith(web + sep))
      return json(res, { error: "접근 불가" }, 403);
    if(path.endsWith("phone-test.html") && (dist||mode!=="demo"||process.env.NODE_ENV==="production"))return json(res,{error:"파일 없음"},404);
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) return json(res, { error: "파일 없음" }, 404);
    res.writeHead(200, {
      "Content-Type": mime[extname(path)] || "application/octet-stream",
      ...([".html", ".js", ".css"].includes(extname(path))
        ? { "Cache-Control": "no-store" }
        : {}),
    });
    res.end(await readFile(path));
  } catch (e) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (!e.status) console.error("Request failed");
    reply(res, { error: e.status ? e.message : "응답을 불러오지 못했어요. 잠시 후 다시 시도해 주세요." }, e.status || 500);
  }
}
// 장소, 예약 설정, 회원 정보를 차례로 읽는다. 지역 이름은 태그보다 먼저 알아야 한다.
async function openDatabase(){
  await loadPlaces();
  learnRegions(places());
  await loadOffers();
  await restore();
  await startBooking();
  startSaving();
  watchPlaces(learnRegions);
  const tidy=()=>sweepPhotos().catch(e=>console.warn("[db] 쓰지 않는 사진을 정리하지 못했습니다.",e.code||""));
  tidy();
  setInterval(tidy,86400000).unref();
  if(!places().length)console.log("공개된 장소가 아직 없습니다. docs/mysql-setup.md의 공개하기를 확인하세요.");
}
export function createServer() {
  return http.createServer(handler);
}
// Keep the default loopback-only binding. Try another port only when explicitly enabled.
export async function startLocal({
  port = 8765,
  autoPort = false,
  maxAttempts = 21,
} = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be an integer from 1 to 65535.");
  for (
    let offset = 0;
    offset < (autoPort ? maxAttempts : 1) && port + offset <= 65535;
    offset++
  ) {
    const server = createServer();
    try {
      await new Promise((ok, no) => {
        server.once("error", no);
        server.listen(port + offset, "127.0.0.1", () => {
          server.removeListener("error", no);
          ok();
        });
      });
      return { server, port: server.address().port };
    } catch (e) {
      // Windows는 예약해 둔 포트에 EACCES로 답한다. 쓰는 중인 포트와 같이 다음 포트로 넘어간다.
      if (!["EADDRINUSE", "EACCES"].includes(e.code) || !autoPort) throw e;
      console.warn(`Port ${port + offset} is ${e.code === "EACCES" ? "not allowed" : "in use"}. Trying the next port.`);
    }
  }
  throw new Error(
    "No free port found. Close an older server or set PORT to another value.",
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    if(mode!=="mysql" && process.env.NODE_ENV==="production") throw Error("운영 서버는 DB_MODE=mysql로 켜야 합니다.");
    await connect();
    if(mysqlMode())await openDatabase();
    const wanted = Number(process.env.PORT || 8765);
    const { server, port } = await startLocal({
      port: wanted,
      autoPort: process.argv.includes("--auto-port"),
    });
    startWeekly();
    const sampleTags = identity.localAccounts && process.argv.includes("--sample-tags");
    if (sampleTags) popularity.fillSample(tags.tagOrder());
    startRanking(tags.tagOrder);
    const url = `http://127.0.0.1:${port}/`;
    console.log(`나들이 v5.0.42 ${mode==="demo"?"memory":mode} · ${url}`);
    console.log(
      `Open ${url} in your browser. Keep this window open. Ctrl+C to stop.`,
    );
    // Browsers keep storage per address, so another port looks empty.
    if(port!==wanted)console.log(`${wanted}번 포트를 이미 쓰고 있어 ${port}번으로 열었습니다. 브라우저는 주소마다 따로 저장하므로 ${wanted}번에서 만든 일정은 여기서 보이지 않습니다. 이전에 켠 창을 닫고 다시 실행하면 보입니다.`);
    if(identity.localAccounts)console.log("로컬 테스트 계정 4개 활성화 · docs/local-accounts.md");
    if(sampleTags)console.log("확인용 가상 태그 집계를 넣었습니다. 실제 이용 기록이 아닙니다.");
    if (process.argv.includes("--open") && process.platform === "win32") {
      const { spawn } = await import("node:child_process");
      const child = spawn(
        "rundll32.exe",
        ["url.dll,FileProtocolHandler", url],
        { detached: true, stdio: "ignore", windowsHide: true },
      );
      child.on("error", () =>
        console.warn(
          `Browser could not be opened automatically. Open ${url} manually.`,
        ),
      );
      child.unref();
    }
    server.on("error", (e) => {
      console.error("Server error:", e.message);
      process.exitCode = 1;
      server.close();
    });
  } catch (e) {
    // 우리가 쓴 안내만 그대로 보여 준다. 드라이버 오류에는 접속 정보가 섞일 수 있다.
    console.error("Startup failed",/[가-힣]/.test(e.message)?e.message:e.code||"configuration");
    // DB 연결이 열려 있으면 스스로 끝나지 않는다.
    process.exit(1);
  }
}
