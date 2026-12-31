// 휴대폰 인증을 작은 새 창에서 받고, 그 창이 닫히면 closed를 한 번 부른다.
// 창을 열지 못하면 null, 열었으면 기다리기를 그만두는 함수를 돌려준다.
const NAME = "nadeuri-phone", WIDTH = 460, HEIGHT = 520;
export function openPhoneWindow(member, closed) {
  const left = Math.max(0, Math.round((window.screenX || 0) + ((window.outerWidth || WIDTH) - WIDTH) / 2)),
    top = Math.max(0, Math.round((window.screenY || 0) + ((window.outerHeight || HEIGHT) - HEIGHT) / 2));
  const child = window.open("/phone#" + encodeURIComponent(member), NAME,
    `popup,width=${WIDTH},height=${HEIGHT},left=${left},top=${top}`);
  if (!child) return null;
  child.focus();
  const timer = setInterval(() => {
    if (!child.closed) return;
    clearInterval(timer);
    closed();
  }, 400);
  return () => clearInterval(timer);
}
