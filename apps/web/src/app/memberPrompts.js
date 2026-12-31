import { h, C, btn } from "../shared/ui.js";
import { Modal } from "../shared/modal.js";
import { scope } from "../shared/consent.js";
import { t } from "../shared/locale.js";

// 맞춤 추천을 켤지 발견 화면에서 묻는다. 닫으면 정하지 않은 채로 두고, 새로고침하기 전에는 다시 묻지 않는다.
const closedFor = new Set();
export class ConsentPrompt extends C {
  state = { open: !closedFor.has(scope(this.props.app.state.user)) };
  close = () => {
    closedFor.add(scope(this.props.app.state.user));
    this.setState({ open: false });
  };
  // 먼저 닫아야 저장하지 못했을 때의 알림이 상자에 가리지 않는다.
  answer(on) {
    this.setState({ open: false });
    return this.props.app.choose(on);
  }
  render() {
    if (!this.state.open) return null;
    return h(Modal, { title: "맞춤 추천을 사용할까요?", close: this.close, className: "consentModal" },
      h("p", null, t("최근 본 장소, 검색, 찜, 예약 기록으로 추천을 맞춰 드릴까요?")),
      h("p", { className: "detail" }, "사용하면 회원의 장소 조회, 찜, 일정 담기, 예약 기록을 여러 사람의 기록과 합쳐 통계와 서비스 개선에도 써요. 사용하지 않아도 검색, 찜, 일정, 예약은 그대로 이용할 수 있고, 이 브라우저의 최근 본 장소와 검색 기록, 계정에 쌓인 행동 기록은 지워요. 이미 합쳐진 5명 이상의 통계는 남아요. 취향 설정에서 언제든 바꿀 수 있어요."),
      h("footer", null,
        btn(t("나중에"), this.close, "textlink"),
        btn("사용 안 함", () => this.answer(false)),
        btn("사용", () => this.answer(true))));
  }
}
// 로그인하기 전에 이 기기에 저장한 찜, 취향, 숨긴 장소를 계정에 더할지 묻는다.
export function mergePrompt(app) {
  const s = app.state;
  return h(
    "div",
    { className: "merge-mask" },
    h(
      "div",
      { className: "panel checkout" },
      h("h2", null, "기기 저장 정보를 계정에 추가할까요?"),
      h(
        "p",
        null,
        [["찜", s.merge.favs], ["취향", s.merge.prefs.tags], ["숨긴 장소", s.merge.hidden]]
          .filter(([, x]) => x.length).map(([k, x]) => t(k) + " " + x.length).join(" · "),
      ),
      btn("계정에 추가", () => app.mergeDevice(), "btn primary"),
      btn("기기에만 유지", () => app.setState({ merge: null })),
    ),
  );
}
