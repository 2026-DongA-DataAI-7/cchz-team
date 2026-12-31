import { latest } from "../shared/latest.js";
import {deleteButton} from "../shared/deleteButton.js";
import { Avatar } from "./avatar.js";
import { Names } from "./showcase.js";
import { dialog } from "../shared/dialog.js";
import {openPhoneWindow} from "./phoneCheck.js";
import {t} from "../shared/locale.js";
import { h, C, api, btn, row } from "../shared/ui.js";
import { Photos, Upload } from "../shared/photos.js";
export function stars(v) {
  const n = Math.round(v * 2) / 2;
  return h(
    "span",
    { className: "gold39", "aria-label": v.toFixed(1)+" / 5" },
    ...[0, 1, 2, 3, 4].map((i) =>
      h(
        "span",
        { key: i, className: n >= i + 1 ? "" : n > i ? "half39" : "empty39" },
        "★",
      ),
    ),
  );
}
export function rating(x) {
  if (!x?.count) return h("span", { className: "score39 quiet" }, "리뷰 없음");
  const v = Number(x.mean ?? x.avg),
    c =
      x.count > 1000
        ? (Math.floor(x.count / 100) * 100).toLocaleString("ko-KR") + "+"
        : x.count.toLocaleString("ko-KR");
  return h(
    "span",
    { className: "score39" },
    stars(v),
    h("b", null, v.toFixed(1)),
    " / 5 · " + t("리뷰 " + c + "개"),
  );
}
const blank = {
  text: "",
  images: [],
  score: 0,
  id: null,
  error: "",
  recordId: "",
};
export class Reviews extends C {
  state = { ...blank, list: [], sort: "추천순" };
  componentDidMount() {
    this.load();
  }
  componentDidUpdate(prev) {
    if (
      prev.user?.id !== this.props.user?.id ||
      prev.place !== this.props.place
    ) {
      this.stopPhone?.();
      this.setState({ ...blank, options: null });
      this.load();
    } else if (prev.version !== this.props.version) this.load();
  }
  asks = latest();
  componentWillUnmount() {
    this.asks();
    this.stopPhone?.();
  }
  // 이미 열린 창이 있으면 같은 창을 다시 앞으로 가져온다.
  verifyPhone() {
    this.stopPhone?.();
    this.stopPhone = openPhoneWindow(this.props.user.id, () => this.phoneClosed());
    this.setState({ error: this.stopPhone ? "" : t("인증 창을 열지 못했어요. 팝업 차단을 풀고 다시 눌러 주세요.") });
  }
  async phoneClosed() {
    try {
      if (await this.props.checkPhone()) this.editor?.querySelector("textarea")?.focus();
    } catch (e) {
      this.setState({ error: t(e.message) });
    }
  }
  async load() {
    const current = this.asks();
    try {
      const id = encodeURIComponent(this.props.place);
      const list = await api("reviews?place=" + id),
        options =
          this.props.user?.role === "member"
            ? await api("review-options?place=" + id)
            : null;
      if (!current()) return;
      this.setState({
        list,
        options,
        recordId: options?.verified.some((o) => o.id === this.state.recordId)
          ? this.state.recordId
          : options?.general
            ? ""
            : options?.verified[0]?.id || "",
      });
    } catch (e) {
      if (current()) this.setState({ error: e.message });
    }
  }
  async send(action, id, reason) {
    if (this.state.busy) return;
    this.setState({ busy: true, error: "" });
    try {
      const { text, score, images, recordId } = this.state;
      if (action !== "save") {
        await api("reviews", { action, id, reason, place: this.props.place });
        if (action === "report") {
          this.setState({ message: "신고가 접수됐어요." });
          return;
        }
        if (this.state.id === id) this.setState(blank);
        await this.load();
        this.props.refresh();
        return;
      }
      if(this.props.user?.phoneVerified!==true) throw Error(t("휴대폰 인증이 필요해요."));
      if(!score)throw Error(t("별점을 선택하세요."));
      if([...text.trim()].length<15) throw Error(t("후기는 15자 이상 입력해 주세요."));
      await api("reviews", {
        action,
        id,
        place: this.props.place,
        reason,
        text,
        score,
        images,
        recordId,
      });
      this.setState({
        ...blank,
        message: action === "report" ? "신고가 접수됐어요." : "저장했어요.",
        sort: "추천순",
      });
      await this.load();
      this.props.refresh();
    } catch (e) {
      if (action !== "save") throw e;
      this.setState({ error: e.message });
    } finally {
      this.setState({ busy: false });
    }
  }
  render() {
    const s = this.state,
      user = this.props.user,
      items = [...s.list];
    if(s.sort==="최신순") items.sort((a,b)=>b.at.localeCompare(a.at));
    if (s.sort === "높은 평점순") items.sort((a, b) => b.score - a.score);
    if (s.sort === "낮은 평점순") items.sort((a, b) => a.score - b.score);
    return h(
      "section",
      { className: "reviews", id: "reviews" },
      h("h2", null, "방문 리뷰 " + items.length),
      !!items.length &&
        h(
          "div",
          { className: "summary39" },
          h(
            "div",
            null,
            h(
              "strong",
              null,
              (items.reduce((a, x) => a + x.score, 0) / items.length).toFixed(
                1,
              ),
            ),
            " / 5",
            h(
              "div",
              null,
              stars(items.reduce((a, x) => a + x.score, 0) / items.length),
            ),
          ),
          h(
            "div",
            { className: "distribution" },
            // 0.5점은 올려서 센다. 4.5점은 5점 줄, 0.5점은 1점 줄이다.
            ...[5,4,3,2,1].map((n) => {
              const count = items.filter((x) => Math.ceil(x.score) === n).length;
              return h(
                "div",
                { key: n },
                n,
                h("progress", { value: count, max: items.length, "aria-label": n + " / 5" }),
                count,
              );
            }),
          ),
        ),
      h(Photos, { list: items.flatMap((x) => x.images) }),
      s.error && h("p", { role: "alert" }, s.error),
      s.message && h("p", { role: "status" }, s.message),
      items.length
        ? row(
            btn(
              "사진만",
              () => this.setState({ photos: !s.photos }),
              s.photos ? "pill active" : "pill",
            ),
            ...["추천순","최신순", "높은 평점순", "낮은 평점순"].map((v) =>
              btn(
                v,
                () => this.setState({ sort: v }),
                s.sort === v ? "pill active" : "pill",
                { key: v },
              ),
            ),
          )
        : h("p", null, "아직 등록된 리뷰가 없어요."),
      ...items
        .filter((x) => !s.photos || x.images.length)
        .map((x) =>
          h(
            "article",
            { className: "review", key: x.id },
            row(
              h(Avatar, { user: x }),
              h("strong", null, x.author),
              h(Names, { user: x }),
              stars(x.score),h("small",null,x.score," / 5"),
              h("small", null, x.at.slice(0, 10)," · ",t(x.kind),x.phoneVerified&&" · "+t("본인번호 인증"),x.phoneDemo&&" · "+t("시연")),
            ),
            h("p", { translate: "no" }, x.text),
            h(Photos, { list: x.images }),
            x.reply && h("blockquote", null, "사업자 답변 · " + x.reply),
            x.mine
              ? row(
                  user?.phoneVerified===true&&btn("수정", () => {
                    this.setState(
                      {
                        text: x.text,
                        images: x.images,
                        score: x.score,
                        id: x.id,
                        message: "",
                      },
                      () => this.editor?.scrollIntoView(),
                    );
                  }),
                  deleteButton("작성한 리뷰를 삭제할까요?", () => this.send("delete", x.id), {description:x.text}),
                )
              : user?.role === "member" &&
                  btn(
                    "신고",
                    () =>
                      dialog({
                        title: "리뷰 신고",
                        description: x.text,
                        field: "상세 사유",
                        max: 170,
                        report: true,
                        action: "신고",
                        submit: (reason) => this.send("report", x.id, reason),
                      }),
                    "textlink",
                  ),
          ),
        ),
      user?.role === "member"
        ? user.phoneVerified!==true ? h("div",{className:"phoneGate"},h("p",null,t("리뷰를 쓰려면 휴대폰 인증이 필요해요.")),
            btn(t("리뷰 쓰기"),()=>this.verifyPhone(),"btn primary"))
          : !s.id && !s.options?.general && !s.options?.verified.length
          ? null
          : h(
              "form",
              {
                className: "editor",
                ref: (e) => (this.editor = e),
                onSubmit: (e) => {
                  e.preventDefault();
                  this.send("save", s.id);
                },
              },
              !s.id &&
                s.options?.verified.length > 0 &&
                h(
                  "select",
                  {
                    value: s.recordId,
                    onChange: (e) =>
                      this.setState({ recordId: e.target.value }),
                  },
                  s.options.general && h("option", { value: "" }, "일반 방문"),
                  ...s.options.verified.map((x) =>
                    h(
                      "option",
                      { key: x.id, value: x.id },
                      [
                        x.kind === "order" ? "구매 인증" : "예약 인증",
                        x.date,
                        x.time,
                        x.id.slice(-5),
                      ].join(" "),
                    ),
                  ),
                ),
              h("strong", null, s.id ? "리뷰 수정" : "방문은 어떠셨나요?"),
              h(ScorePicker,{value:s.score,change:score=>this.setState({score})}),
              h("textarea", {
                maxLength: 800,
                required: true,
                value: s.text, minLength:15,placeholder:t("후기는 15자 이상 입력해 주세요."),
                onChange: (e) => this.setState({ text: e.target.value }),
              }),
              h(Upload, {
                list: s.images,
                change: (images) => this.setState({ images }),
              }),
              row(
                h(
                  "button",
                  { className: "btn primary", disabled: s.busy },
                  s.id ? "수정 저장" : "리뷰 등록",
                ),
                s.id &&
                  btn("취소", () =>
                    this.setState({ ...blank, recordId: s.recordId }),
                  ),
              ),
            )
        : !user && btn("로그인하고 리뷰 쓰기", this.props.login),
    );
  }
}

export function ScorePicker({value,change}){
  return h("div",{className:"choose480",role:"group","aria-label":t("별점")},
    [1,2,3,4,5].map(n=>h("span",{key:n,className:"pair480"},
      [n-0.5,n].map((score,i)=>btn(h("span",{"aria-hidden":true},"★"),()=>change(score),
        "slice480"+(value>=score?" filled480":""),{key:i,"aria-pressed":value===score,
          title:score+" / 5","aria-label":score+" / 5"})))),
    h("strong",{"aria-live":"polite"},value?value+" / 5":t("별점 선택")));
}
