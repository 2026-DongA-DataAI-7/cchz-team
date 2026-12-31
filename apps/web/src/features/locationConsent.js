import { h, C, btn, local, store, drop } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { Modal } from "../shared/modal.js";
// 현재 위치를 묻기 전에 받는 동의. 이 브라우저에만 남기며 좌표는 담지 않는다.
// 쓰는 목적이 바뀌면 번호를 올려 다시 묻는다.
const KEY = "locationConsent", VERSION = 1;
const stored = () => local(KEY, null)?.version === VERSION;
// 저장소를 쓸 수 없는 브라우저에서만 이 화면의 답을 기억한다. 쓸 수 있으면 다른 탭의 철회를 따르도록 저장소만 본다.
let here = false;
export const locationAgreed = () => stored() || here;
// 이 탭이나 다른 탭에서 동의가 바뀌면 부른다. 돌려준 함수를 부르면 그만 듣는다.
// watchers는 켜고 끌 때 모두, listeners는 동의를 거뒀을 때만 듣는다.
const listeners = new Set(), watchers = new Set();
const each = (set) => { for (const work of [...set]) work(); };
const tell = () => { each(watchers); if (!locationAgreed()) each(listeners); };
export const onLocationRefused = (work) => { listeners.add(work); return () => listeners.delete(work); };
export const onLocationChange = (work) => { watchers.add(work); return () => watchers.delete(work); };
export const agreeLocation = () => { store(KEY, { version: VERSION, at: new Date().toISOString() }); here = !stored(); tell(); };
// 저장소를 통째로 비우면 key가 null이다.
globalThis.window?.addEventListener?.("storage", (e) => {
  if (e.key === null || e.key === "nadeuri-v1:" + KEY) tell();
});
export const refuseLocation = () => { here = false; drop(KEY); tell(); };
export function LocationTerms() {
  return h("div", { className: "locationTerms" },
    h("p", null, t("주변 찾기, 추천, 길찾기, 여행 도우미에만 현재 위치를 써요.")),
    h("p", null, t("위치는 저장하지 않아요. 필요한 때에만 나들이 서버로 보내고, 길찾기를 하면 카카오모빌리티 같은 경로 서비스에도 보내요.")),
    h("p", null, t("동의하지 않아도 주소로 찾을 수 있어요. 언제든 끌 수 있어요.")));
}
// 길찾기처럼 위치 설정 창을 거치지 않는 곳에서 쓴다.
export class LocationConsent extends C {
  render() {
    const { agree, close } = this.props;
    return h(Modal, { title: "현재 위치를 사용할까요?", close, className: "locationModal" },
      h(LocationTerms),
      h("footer", null, btn(t("닫기"), close), btn(t("동의하고 사용"), () => { agreeLocation(); agree(); }, "btn primary")));
  }
}
