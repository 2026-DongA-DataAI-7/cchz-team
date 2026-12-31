// 사업자가 정한 예약 설정. 장소 목록(content)도 읽으므로 예약 처리와 나눠 둔다.
// MySQL에서는 infrastructure/shop-booking.js가 booking_offer에 저장하고 여기에는 읽은 값만 둔다.
import {fail} from "../../infrastructure/fail.js";
// 결제를 붙이기 전까지 새 예약을 받지 않는다. BOOKING_OPEN=1로 켠 서버만 가상 결제로 예약을 받는다.
// 이미 잡힌 예약의 조회, 취소, 방문 처리는 그대로 된다. 시험은 열어 둔 상태가 기본이다.
export const bookingOpen = () => process.env.BOOKING_OPEN ? process.env.BOOKING_OPEN === "1" : !!process.env.NODE_TEST_CONTEXT;
export const requireOpen = () => bookingOpen() || fail("온라인 예약은 준비 중이에요.", 403);
class Settings extends Map {
  version = 0;
  set(id, value) { this.version++; return super.set(id, value); }
  delete(id) { this.version++; return super.delete(id); }
}
export const settings = new Settings();
export const configured = (id) => bookingOpen() && settings.has(id);
