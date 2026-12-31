import {eventKinds} from "../shared/categories.js";
// 일정 규칙의 모든 기준값. 계산 코드는 이 객체를 인자로 받아 쓴다.
export const courseConfig={
  dayEnd:"21:00",
  halfDayMinutes:300,
  // 저녁이 없는 날, 이 시각부터는 새 장소를 넣지 않는다.
  visitEnd:"17:00",
  meals:{
    breakfast:{label:"아침",from:"07:00",to:"09:30",beforeDeparture:60,maxWait:60,
      subcategories:["음식점","한식","디저트/카페"],excludeTags:["주점","술집"]},
    lunch:{label:"점심",from:"11:00",to:"13:00",
      subcategories:["음식점","한식"],excludeTags:["다실","찻집","카페","주점","술집"]},
    dinner:{label:"저녁",from:"17:00",to:"20:00",
      subcategories:["음식점","한식"],excludeTags:["다실","찻집","카페","주점","술집"]},
  },
  mealGap:180,
  stayLabel:"숙박",
  groups:{meal:"음식",stay:"숙소",visit:["관광지","액티비티","스토어"],experience:["액티비티"]},
  // 액티비티 중 같은 체험 1회 규칙에서 빼는 분류.
  notExperience:eventKinds,
  // 세부 분류의 값이 있으면 먼저 쓴다.
  // 공개된 분류별 평균 체류시간 통계를 찾지 못해 아래 값은 모두 추정이다(2026-12-30 확인, docs/changes-v5.0.10.md).
  duration:{음식:60,"액티비티":90,숙소:60,스토어:30,관광지:60,"축제/공연":60,
    "박물관/전시":90,"디저트/카페":45,"전통시장":60,"사찰":60,"일반 관광지":60,"문화시설":60},
  defaultDuration:60,
  experienceBuffer:15,
  minFree:10,
  detourTolerance:10,
  maxDetour:60,
  // 아래는 일정 화면과 여행 도우미의 추천 코스(tidy)에서만 쓴다.
  // 식사와 숙소를 뺀 하루 방문지의 상한. 채워야 하는 수가 아니다.
  maxVisitsPerDay:5,
  // 식사와 숙소는 이만큼만 돌아가도 고른다(자동차 직선 추정으로 약 12km). 넘으면 넣지 않고 이유를 남긴다.
  maxRoleDetour:20,
  // 방문지를 다 놓은 뒤 식사와 숙소를 가까운 곳으로 다시 고른다.
  resettle:true,
  // 묵는 여행의 첫날을 숙소 가까운 곳에서 시작하려면, 그곳의 장소 수가 가장 몰린 곳의 이 비율은 되어야 한다.
  hubStayShare:.5,
  // 찜한 곳에 더하는 점수. 관심도(0~1)보다 커서 한도 안의 찜을 먼저 고른다.
  favBonus:1,
  // 관심도가 interestMin 이상인 방문지는 가장 덜 돌아가는 곳보다 interestTolerance분까지 더 돌아가도 후보에 둔다.
  interestTolerance:15,interestMin:.05,
  // 식사와 숙소가 아닌 곳은 이만큼만 돌아가도 넣는다. 넓은 지역을 골라도 하루가 한 동네에 모이게 한다.
  maxVisitDetour:30,
  unknownTravel:30,
  similarityPenalty:.5,
  // 같은 체험 비교에서 빼는 넓은 태그. DB 연결 후 태그 그룹 관리로 옮긴다.
  broadTags:["공예","전통","체험","휴식","제작기법","전통공예"],
  info:{closed:"휴무일",checkin:"체크인"},
  maxAddsPerDay:20,
  // 만든 뒤 순서를 정리할 때 장소를 옮겨 보는 횟수의 상한.
  maxTidy:30,
  // 후보가 몰린 곳을 찾을 때 지도를 나누는 칸의 크기(도). 0.05도는 5km쯤이다.
  hubCell:.05,
  maxRequeries:2,
};
