import { configured, bookingOpen } from "./modules/reservation/settings.js";
import { isOperating } from "../../web/src/shared/placePolicy.js";
import {orderStats,storeRoute} from "./modules/order/index.js";
import {listBanners,saveBanner} from "./modules/content/banners.js";
import {listFestivals,saveFestival,deleteFestival} from "./modules/content/festivals.js";
import {list as sqlRecords,ledger,decorate} from "./infrastructure/booking.js";
import * as shop from "./infrastructure/shop-booking.js";
import {readPlans,savePlans} from "./infrastructure/tables/plans.js";
import { beginPhone } from "./modules/identity/phone.js";
import { locationRoute } from "./modules/location/index.js";
import * as support from "./modules/support/index.js";
import * as events from "./modules/notifications/events.js";
import * as id from "./modules/identity/index.js";
import { perMinute } from "./modules/recommend/guard.js";
import * as listings from "./modules/partners/listings.js";
import * as reviews from "./modules/reviews/index.js";
import {mode} from "./infrastructure/db.js";
import * as book from "./modules/reservation/index.js";
import { moderateMedia } from "./modules/content/media.js";
import { revise, reviseInfo } from "./modules/content/quality.js";
import { management, getPlace } from "./modules/content/index.js";
import * as tags from "./modules/tags/index.js";
import { placeInsights } from "./modules/insights/index.js";
import { areaLog } from "./modules/activity/areas.js";
import { weeklyInsights } from "./modules/insights/weekly.js";
const mysql = mode === "mysql";
// 알림과 마케팅 동의 스위치. 비밀번호 요청과 횟수를 나누지 않고 계정마다 센다.
const switchLimit = perMinute(120);
export async function route(req, url, body) {
  const p = url.pathname.slice(5),
    post = req.method === "POST",
    get = req.method === "GET",
    port = req.socket.localPort;
  if(["store","partner/store","admin/store"].includes(p)){
    if(post)id.throttle(req,p);
    return storeRoute(req,url,body);
  }
  const geo = await locationRoute(req, p, body);
  if (geo !== undefined) return geo;
  if (
    post &&
    [
      "login",
      "register",
      "check",
      "pending",
      "verify",
      "recovery/request",
      "recovery/finish",
      "profile",
    ].includes(p)
  )
    id.throttle(req, p);
  if(post && ["phone/start","phone/check"].includes(p)){
    id.throttle(req,p);
    const b=await body(req),owner=b.account===true?id.requireUser(req).id:null;
    if(p==="phone/start") return beginPhone(b.mobileNum,owner,!req.headers["x-forwarded-for"]&&!req.headers.forwarded&&/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host)&&["::1","127.0.0.1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress));
    return id.finishPhone(b,owner);
  }
  if (post && p === "check") return id.check((await body(req)).id);
  if (post && p === "pending") return id.pending(await body(req), port);
  if (post && p === "verify") return id.verify(await body(req));
  if (post && p === "profile") {
    const b = await body(req);
    if (b.avatar !== undefined) b.avatar = reviews.photo(b.avatar);
    return id.update(req, b);
  }
  if (post && p === "switches") {
    switchLimit(id.requireUser(req).id);
    const { alertSettings, marketing } = await body(req);
    return id.update(req, { alertSettings, marketing });
  }
  // 일정은 MySQL 서버에만 함께 저장한다. 메모리 서버에서는 전처럼 브라우저에만 둔다.
  if (mysql && p === "plans") {
    const u = id.requireUser(req);
    if (get) return readPlans(u.id);
    if (post) {
      switchLimit(u.id);
      return savePlans(u.id, await body(req));
    }
  }
  if (get && p === "insights/places") {
    id.role(req, "admin");
    return placeInsights(url.searchParams.get("limit"));
  }
  if (get && p === "insights/weekly") {
    id.role(req, "admin");
    return weeklyInsights(url.searchParams.get("place"), url.searchParams.get("weeks"));
  }
  if (get && p === "review-options") {
    const u = id.requireUser(req);
    return reviews.options(
      u.id,
      url.searchParams.get("place"),
      mysql?await sqlRecords(u.id):book.list(u.id),
    );
  }
  if (get && p === "reviews")
    return reviews.visible(url.searchParams.get("place"), id.user(req));
  if (get && p === "mine") {
    const owner = id.requireUser(req).id;
    return reviews
      .entries()
      .filter((x) => x.owner === owner)
      .map(({ reports, reporters, reason, ...x }) => x);
  }
  if (p === "notifications" && get) {
    const u = id.requireUser(req);
    if (!mysql) book.sweep();
    return { notifications: events.inbox(u.id), marketing: id.marketing(u.id) };
  }
  if (p === "notifications/read" && post) {
    const u = id.requireUser(req),
      b = await body(req);
    return events.read(u.id, b.id, b.all === true);
  }
  if (p === "inbox") {
    const u = id.requireUser(req);
    if (post) {
      const b = await body(req);
      if (b.placeId && !(await getPlace(b.placeId)))
        id.fail("콘텐츠 없음", 404);
      const result = support.submit(u, b),
        ticket = support.list(u.id)[0];
      events.admins("inquiry", ticket.id, "신규 문의 · " + ticket.type, {
        page: 12,
        id: ticket.id,
      });
      if (ticket.placeId)
        events.partner(
          ticket.placeId,
          "inquiry",
          ticket.id,
          "사업장 정보 수정 요청",
          { page: 2 },
        );
      return result;
    }
    if (get) {
      const tickets = support.list(u.id);
      const notifications = events.inbox(u.id);
      return {
        tickets,
        notifications,
        alerts: notifications
          .filter(
            (x) =>
              x.type === "reply" || x.type === "booking" || x.type === "cancel",
          )
          .map((x) => x.text),
      };
    }
  }
  if (post && p === "reviews") {
    const u = id.requireUser(req),
      b = await body(req);
    const result = reviews.review(
      u,
      b,
      await getPlace(b.place),
      mysql?await sqlRecords(u.id):book.list(u.id),
      listings.owned(u),
    );
    const review = reviews.entries().find((x) => x.id === b.id);
    if (b.action === "save" && !b.id) {
      const r = reviews
        .entries()
        .filter((x) => x.owner === u.id && x.place === b.place)
        .at(-1);
      if (r)
        events.partner(
          r.place,
          "review",
          "review:" + r.id,
          "새 리뷰 · " + r.name,
          { page: 7, id: r.id },
        );
    }
    if (b.action === "reply" && review)
      events.send(
        review.owner,
        "review",
        "reply:" + review.id + ":" + review.reply,
        "리뷰 답변 · " + review.name,
        { page: "review", id: review.place },
      );
    if (b.action === "report")
      events.admins("report", "report:" + b.id + ":" + u.id, "리뷰 신고 접수", {
        page: 5,
        id: b.id,
      });
    return result;
  }
  if(get&&p==="banners") return listBanners();
  if (p.startsWith("admin/")) {
    const u = id.role(req, "admin");
    if(p==="admin/banners"&&get) return listBanners(true);
    if(p==="admin/banners"&&post) return saveBanner(await body(req),u);
    if(p==="admin/festivals"&&get) return listFestivals(await management());
    if(["admin/festivals","admin/festivals/delete"].includes(p)&&post){
      const b=await body(req);
      const result=await (p.endsWith("/delete")?deleteFestival(u,b):
        saveFestival(u,b,b.id?(await management()).find(x=>x.id===b.id):null));
      const place=(await management()).find(x=>x.id===(result.id||b.id));
      if(place)book.releaseOffDays(place);
      tags.invalidate();
      return result;
    }
    if (post && p === "admin/nts") {
      id.throttle(req, p);
      return id.verifyBusiness(u, (await body(req)).id);
    }
    if (post && p === "admin/media") {
      const b = await body(req);
      const current = (await management({adminMedia:true})).find(x=>x.id===b.id);
      const result = moderateMedia(u,current,b);
      tags.invalidate();
      return result;
    }
    if (post && p === "admin/quality-info") {
      const b = await body(req);
      const current = (await management({adminMedia:true})).find(x=>x.id===b.id);
      const result = await reviseInfo(u,current,b);
      tags.invalidate();
      return result;
    }
    if (post && p === "admin/quality") {
      const b = await body(req),
        items = await management({adminMedia:true}),
        current = items.find((x) => x.id === b.id);
      if (b.duplicateOf && !items.some((x) => x.id === b.duplicateOf))
        id.fail("중복 대상 ID를 확인하세요.");
      if (
        b.unitPrice != null &&
        (!book.offerFor(current) ||
          !Number.isInteger(b.unitPrice) ||
          b.unitPrice < 1 ||
          b.unitPrice > 10000000)
      )
        id.fail("예약 단가를 확인하세요.");
      const result = await revise(u, current, b);
      if (b.suspended || !isOperating(b))
        await (mysql ? shop : book).releasePending(b.id);
      if (b.unitPrice != null) await (mysql ? shop : book).priceOverride(current, b.unitPrice,u);
      tags.invalidate();
      return result;
    }
    if (post && p === "admin/answer") {
      const b = await body(req),
        result = support.reply(u, b),
        x = support.list().find((t) => t.id === b.id);
      events.send(
        x.owner,
        "reply",
        "ticket:" + x.id + ":" + x.answeredAt,
        x.type + " 답변 도착",
        { page: "ticket", id: x.id },
      );
      return result;
    }
    if (post && p === "admin/correct") {
      const b = await body(req),
        r = (mysql ? await ledger() : book.ledger()).find((x) => x.id === b.id && x.status === "no_show");
      if (!r) id.fail("정정할 내역이 없습니다.", 409);
      const result = await (mysql ? shop.complete : book.partnerComplete)(
        r.placeId,
        { ...b, status: "completed", correction: true },
        u,
      );
      id.record(u, "미방문 정정 · " + b.reason, b.id);
      return result;
    }

    if (get && p === "admin/overview")
      return {
        storeStats:orderStats(),
        tickets: support.list(),
        managed: await (mysql ? decorate : (items) => items.map(book.withPrice))(await management({adminMedia:true})),
        ntsReady: !!process.env.NTS_SERVICE_KEY?.trim(),
        members: id.members(),
        reviews: reviews.adminEntries(),
        audit: id.audit,
        entries: [...listings.drafts].map(([owner, d]) => ({ ...d, owner })),
        records: mysql ? await ledger() : book.ledger(true),
      };
    if (post && p === "admin/decision") return id.decide(await body(req), u);
    if (post && p === "admin/member") return id.manage(await body(req), u);
    if (post && p === "admin/publish") {
      const d = listings.publish(u, await body(req));
      if (d.state === "게시 승인" && (await getPlace(d.id)))
        for (const product of d.products || []) {
          if (product.type !== "행사") continue;
          for (const member of id.members())
            if (member.status === "active" && member.role === "member")
              events.send(
                member.id,
                "promo",
                "event:" + d.id + ":" + product.title,
                d.name + " · " + product.title,
                { page: "place", id: d.id },
              );
        }
      tags.invalidate();
      return d;
    }
    if (get && p === "admin/areas") {
      const member = id.members().find((x) => x.id === url.searchParams.get("member"));
      if (!member) id.fail("회원을 찾을 수 없습니다.", 404);
      // 다녀온 지역은 개인정보라 누가 보았는지 남긴다.
      id.record(u, "지도 조각 기록 조회", member.loginId);
      return areaLog(member.id);
    }
    if (get && p === "admin/tags/popularity") return tags.popularityReport();
    if (p === "admin/tags") {
      if (get) return tags.adminTags();
      if (post) {
        const b = await body(req),
          out = tags.change(
            b,
            b.action === "assign"
              ? (await management()).find((x) => x.id === b.placeId)
              : null,
          );
        id.record(u, "태그·질문 관리", String(b.action || b.op || ""));
        return out;
      }
    }
  }
  if (p.startsWith("partner/")) {
    const u = id.role(req, "partner"),
      place = listings.owned(u);
    if (get && p === "partner/overview")
      return {
        biz: id.ownBusiness(u),
        entry: listings.current(u.id),
        live: (await management()).find((x) => x.id === place),
        configured: configured(place),
        booking: bookingOpen(),
        reviews: reviews
          .entries()
          .filter((x) => x.place === place)
          .map(({ owner, reports, reporters, reason, ...x }) => x),
        records: mysql ? await ledger(place) : book.ledger().filter((x) => x.placeId === place),
      };
    if (post && p === "partner/entry") {
      const entry = listings.save(u, await body(req));
      if (place) tags.invalidate();
      return entry;
    }
    if (!place) id.fail("게시 승인된 사업장이 필요합니다.", 403);
    if (get && p === "partner/day")
      return (mysql ? shop.day : book.partnerDay)(place, url.searchParams.get("date"));
    if (post && p === "partner/adjust")
      return (mysql ? shop : book).adjust(place, await body(req), u.id);
    if (post && p === "partner/settings") {
      const o = await (mysql ? shop : book).configure(place, await body(req),u);
      tags.invalidate();
      return o;
    }
    if (post && p === "partner/complete")
      return (mysql ? shop.complete : book.partnerComplete)(place, await body(req), u);
  }
}
