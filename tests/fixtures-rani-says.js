// 여행 도우미가 알아들어야 하는 말 모음. 쓰다가 못 알아들은 말을 여기에 더하고, 규칙이나 AI를 고칠 때마다 전부 다시 돌린다.
// 초안(경주 1박 2일, 18곳)을 보여 준 뒤에 한 말이다. want는 골라야 하는 행동이다.
// plan_new: 새 일정, other: 초안을 고치는 말이 아님(장소 찾기나 대화로 간다).
export const SAID=[
  // 2026-12-30 마스터가 찾은 말
  {q:"너무많은데 1일 일정에서 1,4,6,7,9번 2일차에서 10, 13,15,16 로해주라",want:"plan_keep",numbers:[1,4,6,7,9,10,13,15,16]},
  // 번호로 남기기
  {q:"1,4,6,7,9번만",want:"plan_keep",numbers:[1,4,6,7,9]},
  {q:"1, 4, 6번만 해주라",want:"plan_keep",numbers:[1,4,6]},
  {q:"2번이랑 5번만 남겨줘",want:"plan_keep",numbers:[2,5]},
  {q:"1~3번만 갈래",want:"plan_keep",numbers:[1,2,3]},
  // 번호로 빼기
  {q:"3번 빼줘",want:"plan_remove",numbers:[3]},
  {q:"3번이랑 5번 빼줘",want:"plan_remove",numbers:[3,5]},
  {q:"12번은 삭제해줘",want:"plan_remove",numbers:[12]},
  {q:"3번 취소",want:"plan_remove",numbers:[3]},
  {q:"2일차에서 11번 12번 제외",want:"plan_remove",numbers:[11,12]},
  // 줄이기
  {q:"너무 많아",want:"plan_reduce"},
  {q:"너무많은데",want:"plan_reduce"},
  {q:"좀 줄여줘",want:"plan_reduce"},
  {q:"일정이 빡빡해",want:"plan_reduce"},
  {q:"2일차는 줄여줘",want:"plan_reduce",day:2},
  {q:"하루 3곳으로 줄여줘",want:"plan_reduce",count:3},
  {q:"2일차 3곳으로 줄여줘",want:"plan_reduce",day:2,count:3},
  // 처음부터, 되돌리기
  {q:"처음부터 다시",want:"plan_reset"},
  {q:"다시 짜줘",want:"plan_reset"},
  {q:"되돌리기",want:"plan_undo"},
  {q:"아까 걸로 되돌려줘",want:"plan_undo"},
  {q:"원래대로 해줘",want:"plan_undo"},
  // 바꿔 넣기(아직 못 한다. 못 한다고 말하고 빼기를 권한다)
  {q:"5번 대신 카페",want:"plan_replace",numbers:[5]},
  {q:"5번 말고 카페로",want:"plan_replace",numbers:[5]},
  {q:"7번 다른 곳으로 바꿔줘",want:"plan_replace",numbers:[7]},
  // 애매한 말은 초안에 대해 되묻는다
  {q:"3번",want:"ask",numbers:[3]},
  // 초안이 있어도 새 일정으로 읽는 말
  {q:"부산 1박 2일 일정 짜줘",want:"plan_new"},
  {q:"2박 3일로 바꿔줘",want:"plan_new"},
  {q:"부산으로 갈래",want:"plan_new"},
  {q:"부산으로 다시 짜줘",want:"plan_new"},
  {q:"2박 3일로 다시 짜줘",want:"plan_new"},
  // 초안을 고치는 말이 아님
  {q:"조용한 절 없냐",want:"other"},
  {q:"경주 맛집 추천해줘",want:"other"},
  {q:"졸리다",want:"other"},
  {q:"고마워",want:"other"},
  {q:"예약 취소하고 싶어",want:"other"},
  {q:"3명이서 갈 거야",want:"other"},
  {q:"사람 많은 곳은 싫어",want:"other"},
  {q:"10시 출발로 해줘",want:"other"},
  // 2026-12-30 심사에서 찾은 말. 묻는 말은 고치지 않는다(전에는 "남길까요, 뺄까요?"라고 되물었다).
  {q:"3번 어때?",want:"other"},
  {q:"3번 어디야?",want:"other"},
  {q:"3번 예약해줘",want:"other"},
  {q:"3번 빼면 어때",want:"other"},
  {q:"3번 빼도 될까",want:"other"},
  // 종류와 일차로 빼기
  {q:"숙소 빼줘",want:"plan_remove",kinds:["stay"]},
  {q:"점심 빼줘",want:"plan_remove",kinds:["lunch"]},
  {q:"2일차 빼줘",want:"plan_remove",day:2},
  {q:"2일차 점심은 빼줘",want:"plan_remove",kinds:["lunch"],day:2},
  {q:"저녁은 다 빼줘",want:"plan_remove",kinds:["dinner"]},
  {q:"밥은 빼주세요",want:"plan_remove",kinds:["breakfast","lunch","dinner"]},
  {q:"숙소만 남겨줘",want:"plan_keep",kinds:["stay"]},
  // 범위
  {q:"1번부터 5번까지 빼줘",want:"plan_remove",numbers:[1,2,3,4,5]},
  {q:"1번~3번 빼줘",want:"plan_remove",numbers:[1,2,3]},
  {q:"2번부터 4번만 남겨줘",want:"plan_keep",numbers:[2,3,4]},
  {q:"3번만 빼줘",want:"plan_remove",numbers:[3]},
  {q:"3번 빼고 가자",want:"plan_remove",numbers:[3]},
  // 기간 바꾸기, 모두 빼기
  {q:"2박으로 늘려줘",want:"plan_new"},
  {q:"당일치기로 바꿔줘",want:"plan_new"},
  {q:"일정 지워줘",want:"plan_remove"},
  {q:"다 빼줘",want:"plan_remove"},
  {q:"방금 거 취소해줘",want:"plan_undo"},
  {q:"3곳만",want:"plan_reduce",count:3},
  // 반대로 읽기 쉬운 말은 고치지 않고 되묻는다
  {q:"3번은 빼지 마",want:"ask",numbers:[3]},
  {q:"3번 지우지마",want:"ask",numbers:[3]},
  {q:"1번 빼고 다 빼줘",want:"ask",numbers:[1]},
  {q:"1,2,3번 말고 다 빼줘",want:"ask",numbers:[1,2,3]},
  {q:"3번은 남겨두고 나머지 줄여줘",want:"ask",numbers:[3]},
  {q:"1,4번은 빼고 6번은 남겨줘",want:"ask",numbers:[1,4,6]},
  {q:"3번 삭제하지 말고 5번 삭제해줘",want:"ask",numbers:[3,5]},
  {q:"5번은 그대로 두고 나머지 빼줘",want:"ask",numbers:[5]},
  {q:"숙소는 빼지 말고 점심만 빼줘",want:"ask"},
  {q:"3번 말고",want:"ask",numbers:[3]},
  {q:"7번 빼지 말아줘",want:"ask",numbers:[7]},
  {q:"2번 안 빼도 돼",want:"other"},
  // 2026-12-30 재심사에서 찾은 말. 번호와 함께 말한 일차와 종류는 버리지 않고 넘긴다(맞지 않으면 실행하는 쪽이 되묻는다).
  {q:"2일차 1번 빼줘",want:"plan_remove",numbers:[1],day:2},
  {q:"3번 숙소 빼줘",want:"plan_remove",numbers:[3],kinds:["stay"]},
  {q:"3번 빼줄래?",want:"plan_remove",numbers:[3]},
  {q:"3번 빼고 싶어",want:"plan_remove",numbers:[3]},
  {q:"3번 삭제 부탁드려요",want:"plan_remove",numbers:[3]},
  {q:"일정이 너무 빡빡해요",want:"plan_reduce"},
  {q:"3번 빼줄 수 있어?",want:"other"},
  // v5.0.23: 아직 할 수 없는 고치기. 못 한다고 말하고 할 수 있는 것을 권한다.
  {q:"점심 바꿔줘",want:"plan_cannot",kinds:["lunch"]},
  {q:"숙소 다른 데로",want:"plan_cannot",kinds:["stay"]},
  {q:"저녁 딴 곳으로 바꿔줘",want:"plan_cannot",kinds:["dinner"]},
  {q:"2일차 한 곳 더 넣어줘",want:"plan_cannot"},
  {q:"한 곳 더 추가해줘",want:"plan_cannot"},
  // 다른 낱말이 섞였으면 먼저 평소처럼 답을 구한다.
  {q:"첨성대 넣어줘",want:"other"},
  {q:"저녁 메뉴 바꿔줘",want:"other"},
];
// 고치면 안 되는 말. 일정을 고치는 말 말고 다른 말이 섞였으면 초안이 떠 있어도 고치지 않고 AI와 장소 찾기로 보낸다.
// 힘들다는 말인지는 거기서 판단한다. 문장을 하나씩 막는 것이 아니라, 고치는 말만으로 된 문장일 때만 고친다.
export const NOT_EDITS=[
  "요즘 힘든 일이 너무 많아서 다 내려놓고 싶어","사는 게 너무 빡빡해서 이제 그만하고 싶어","처음부터 다시 태어나고 싶어 너무 지쳤어",
  "할 일이 너무 많아 지친다","다 지워버리고 싶어","전부 없애버리고 사라지고 싶어","이제 다 그만할래","너무 많아 힘들어","빚이 너무 많아","걱정이 많네",
  "다 빼앗긴 기분이야","내 인생에서 나를 빼줘","나 같은 건 없애줘","기억을 지워줘","다시 만들 수 있을까 내 인생","원래대로 돌아가고 싶어 예전의 나로",
  "2,3시간 정도만 걸으면 좋겠어","처음부터 끝까지 얼마나 걸려?","하루 2곳 정도 맛집 추천해줘","3명이서 2박 할 건데 방 있어?","1,2월에 가기 좋은 곳",
  "사람이 너무 많은 곳은 빼고 추천해줘","3번 버스 타면 돼?","줄여서 말하면 뭐야","5번 넘게 가 본 곳이야",
  "다 빼고 싶어","전부 지우고 싶어","하루하루 너무 빡빡해","하루하루가 너무 많아","사는 게 너무 빡빡해","경주는 2번 가봤어 안 가본 곳 추천해줘","경주 3번째 가는데 새로운 데 추천해줘",
];
