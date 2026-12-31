// 사용자에게 그대로 보여 줄 오류. status는 응답 코드다.
export function fail(msg, status = 400) {
  throw Object.assign(Error(msg), { status });
}
