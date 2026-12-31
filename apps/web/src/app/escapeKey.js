// Esc 한 번에 창 하나만 닫는다. 먼저 닫혀야 할 창이 떠 있으면 그 창에 맡긴다.
const ON_TOP = 'dialog[open],.viewer,.zoom39,.account4 nav,#saved-trips,.timePop.open';

export function escapeTarget(event, state) {
  // 한글을 조합하는 중의 Esc는 글자 조합을 취소하는 키다.
  if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return null;
  if (document.querySelector(ON_TOP)) return null;
  const inChat = !!document.activeElement?.closest?.(".ai-window");
  if (state.chat && (inChat || !state.detail)) return "chat";
  return state.detail ? "detail" : null;
}
