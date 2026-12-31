// 태그 인기 집계의 기준값. 조작 방지 기준은 여기에서만 바꾼다.
const guests=Number(process.env.TAG_GUEST_DAILY_LIMIT);
export const POPULARITY={
  // 순위는 계산할 04시의 전날까지 30일 합계로 정하고, 5회 미만이면 순위를 매기지 않는다. 한국 시간 4시에 하루 한 번 계산한다.
  days:30,minimum:5,hour:4,
  // 한 접속 주소에서 비회원에게 인정하는 하루 횟수. 세 사람이 열 개씩 고르는 정도다.
  // 한 주소만으로는 의심 기준(100회)에 닿지 못한다.
  guestDaily:Number.isInteger(guests)&&guests>0?guests:30,
  // 한 주소에서 1분에 20번을 넘게 요청하면 10분 동안 그 주소의 집계만 멈춘다.
  perMinute:20,pauseMinutes:10,
  // 하루 합계가 직전 7일 평균의 5배를 넘고 100회 이상이면 의심이다. 처음 집계한 지 7일이 안 된 태그는 판정하지 않는다.
  baseDays:7,times:5,least:100,
};
