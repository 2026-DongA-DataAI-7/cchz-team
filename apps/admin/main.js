import {ShopDesk} from "/src/features/shopDesk.js";
import { Banners } from "./banners.js";
import { Festivals } from "./festivals.js";
import { FESTIVAL_ID } from "/src/shared/festival.js";
import {t} from "/src/shared/locale.js";
import { dialog } from "/src/shared/dialog.js";
import { Business } from "./business.js";
import { ContentReview } from "./contentreview.js";
import { Quality } from "./quality.js";
import { Questions } from "./questions.js";
import { Console } from "./console.js";
import { TagAdmin } from "./tags.js";
import { AreaLog } from "./arealog.js";
import { Popularity } from "./popularity.js";
import { h, btn, row } from "/src/shared/ui.js";
class Admin extends Console {
  area = "admin";
  menu = [
    "통합 운영 현황",
    "회원 관리",
    "사업자 승인",
    "콘텐츠 검토",
    "통합 태그",
    "리뷰 및 신고",
    "예약·주문",
    "정부지원사업",
    "추천 질문",
    "AI 시스템",
    "관리자 권한",
    "접속 및 변경 기록",
    "고객 문의",
    t("배너 관리"),
    t("스토어 상품 관리"),
    t("축제·공연 관리"),
  ];
  go(i,filter){
    this.setState({reviewFilter:i===5?(filter||"reported"):"reported",completedOnly:i===6&&filter==="completed"});
    super.go(i);
  }
  // 회원 정지, 정지 해제, 관리자 지정. 최고 관리자와 자신은 바꿀 수 없고, 관리자 계정과 권한은 최고 관리자만 바꾼다.
  standing(x) {
    const me = this.state.me, top = me?.role === "root";
    if (!me || x.id === me.id || x.role === "root" || (x.role === "admin" && !top)) return "—";
    const ask = (title, action, more = {}, note = "이 계정의 로그인이 모두 끊깁니다.") =>
      dialog({
        title,
        description: x.loginId + " · " + t(note),
        action: title,
        ...(action === "suspend" ? { field: "정지 사유", max: 200 } : {}),
        submit: (reason) => this.save("admin/member", { id: x.id, action, ...(action === "suspend" ? { reason } : {}), ...more }, true),
      });
    return row(
      x.blocked
        ? btn(t("정지 해제"), () => ask("정지 해제", "resume", {}, "전에 한 로그인은 다시 쓸 수 없습니다."))
        : btn(t("정지"), () => ask("회원 정지", "suspend")),
      top && x.status === "active" && x.role === "member" && btn(t("관리자 지정"), () => ask("관리자 지정", "role", { role: "admin" })),
      top && x.role === "admin" && btn(t("관리자 해제"), () => ask("관리자 해제", "role", { role: "member" })),
    );
  }
  page(d, i) {
    const biz = d.members.filter((x) => x.company),
      pending = biz.filter((x) => x.status === "review"),
      content = d.entries.filter((x) => x.state === "검토 중"),
      reports = d.reviews.filter(x=>(x.reportCount??x.reports?.length??0)>0),
      completed = d.records.filter(x=>x.status==="completed"),
      photos = d.reviews.filter(x=>x.images?.length&&!x.hidden);
    const queue = () =>
      this.table(pending, {
        아이디: "loginId",
        상호: "company",
        "등록번호 끝자리": "number",
        신청서: () => btn("신청 목록", () => this.go(2)),
      });
    if(i===15)return h(Festivals);
    if(i===14)return h(ShopDesk,{admin:true});
    if(i===13) return h(Banners,{items:this.state.items});
    if (!i)
      return h(
        "div",
        null,
        this.metrics([
          ["가입 계정", d.members.length, 1],
          ["사업자 심사", pending.length, 2],
          ["게시 대기", content.length, 3],
          ["신고 리뷰", reports.length, 5],
        ]),
        this.metrics([[t("휴대폰 인증 완료"),d.members.filter(x=>x.status==="active"&&x.phoneVerified===true).length,1],
          [t("이용 확인 완료"),completed.length,6,"completed"],
          [t("사진 후기"),photos.length,5,"photos"]]),
        d.storeStats&&this.metrics([[t("중개 주문"),d.storeStats.orders,14],[t("알림 발송"),d.storeStats.sent,14]]),
        h("h2", null, "승인 대기 사업장"),
        queue(),
        h("h2", null, "최근 변경"),
        this.logs(d.audit.slice(0, 5)),
      );
    if (i === 1 || i === 10)
      return h(
        "div",
        null,
        h("input", {
          className: "query",
          placeholder: "아이디, 닉네임#번호, 이메일, 역할, 상태",
          value: this.state.q,
          onChange: (e) => this.setState({ q: e.target.value }),
        }),
        this.state.mapOf && h(AreaLog, { key: this.state.mapOf.id, member: this.state.mapOf, close: () => this.setState({ mapOf: null }) }),
        this.table(
          d.members.filter(
            (x) =>
              (i === 1 || ["root", "admin"].includes(x.role)) &&
              [x.loginId, x.nickname + "#" + x.tag, x.email, x.role, x.status]
                .join(" ")
                .toLowerCase()
                .includes(this.state.q.toLowerCase()),
          ),
          {
            아이디: "loginId",
            닉네임: (x) => x.nickname + (x.tag ? "#" + x.tag : ""),
            이메일: "email",
            권한: "role",
            상태: (x) => (x.blocked ? t("정지 중") : x.status),
            [t("계정 관리")]: (x) => this.standing(x),
            [t("휴대폰 인증")]:x=>t(x.phoneVerified?"인증 완료":"미인증"),
            [t("인증 방식")]:x=>x.phoneProvider||"—",
            [t("휴대폰 번호")]:x=>x.phoneMasked||"—",
            [t("인증일")]:x=>x.phoneVerifiedAt?.slice(0,10)||"—",
            가입일: (x) => x.created.slice(0, 10),
            "지도 조각": (x) => btn("기록 보기", () => this.setState({ mapOf: x })),
          },
        ),
      );
    if (i === 2)
      return h(Business, { office: this, rows: biz, ready: d.ntsReady });
    if (i === 3)
      return h(
        "div",
        null,
        h(ContentReview, { office: this, rows: d.entries, members: d.members }),
        h(Quality, { office: this, rows: d.managed.filter(x=>!x.id.startsWith(FESTIVAL_ID)), audit: d.audit }),
      );
    if (i === 4 || i === 8)
      return h("div", null, i === 4 && h(Popularity), h(i === 4 ? TagAdmin : Questions, {
        items: d.managed,
        changed: () => this.load(),
      }));
    if(i===5){
      const key=this.state.reviewFilter||"reported";
      const lists={reported:reports,all:d.reviews,photos};
      return h("section",null,row(...[["reported","신고 리뷰"],["all","전체 리뷰"],["photos","사진 후기"]]
        .map(([k,label])=>btn([t(label)," (",lists[k].length,")"],()=>this.setState({reviewFilter:k}),
          "btn"+(key===k?" primary":""),{key:k,"aria-pressed":key===k}))),this.reviews(lists[key],true));
    }
    if (i === 6)
      return h("section",null,row(...[[false,"예약·주문"],[true,"이용 확인 완료"]].map(([v,label])=>
        btn([t(label)," (",(v?completed:d.records).length,")"],()=>this.setState({completedOnly:v}),
          "btn"+(!!this.state.completedOnly===v?" primary":""),{key:label,"aria-pressed":!!this.state.completedOnly===v}))),
      this.table(this.state.completedOnly?completed:d.records, {
        이력: (x) =>
          x.history
            .map((e) =>
              [e.status, e.at, e.actor, e.reason].filter(Boolean).join(" · "),
            )
            .join(" / "),
        정정: (x) =>
          !x.stored && x.status === "no_show" &&
          btn("이용 완료로 정정", () =>
            dialog({
              title: "이용 결과 정정",
              field: "정정 사유",
              action: "저장",
              submit: (reason) =>
                this.save("admin/correct", { id: x.id, reason }, true),
            }),
          ),
        사업장: "name",
        날짜: "date",
        회차: "time",
        상태: "status",
        금액: "amount",
      }));
    if (i === 12)
      return this.table(d.tickets, {
        분류: "type",
        상태: (x) => (x.answer ? "답변 완료" : "접수"),
        콘텐츠: "placeId",
        문의: "text",
        답변: "answer",
        처리: (x) =>
          btn("답변", () =>
            dialog({
              title: "문의 답변",
              description: x.text,
              field: "답변",
              value: x.answer || "",
              action: "저장",
              submit: (text) =>
                this.save("admin/answer", { id: x.id, text }, true),
            }),
          ),
      });
    if (i === 11) return this.logs(d.audit);
  }
  logs(items) {
    return this.table(items, {
      일시: (x) => new Date(x.at).toLocaleString("ko-KR"),
      담당자: "actor",
      작업: (x) => x.action + ("before_price" in x ? " · " + [x.before_price, x.after_price].map((v) => v == null ? "없음" : v.toLocaleString("ko-KR") + "원").join(" → ") : ""),
      대상: "target",
    });
  }
}
ReactDOM.render(h(Admin), document.getElementById("root"));
