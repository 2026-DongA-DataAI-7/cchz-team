// 도 하나를, 그리고 전국을 다 모으면 주는 칭호. 이름은 지역 사투리와 농담에서 땄다. 큰 도시는 옆 도에 넣는다.
// 모은 조각으로 계산하므로 따로 저장하지 않는다. art는 메달 그림의 파일 이름이다.
export const PROVINCES=[
  {title:"지옥철 생존자",art:"subway",where:"서울, 인천, 경기",keys:"서울 인천 강화군 옹진군 수원시 성남시 의정부시 안양시 부천시 광명시 평택시 동두천시 안산시 고양시 과천시 구리시 남양주시 오산시 시흥시 군포시 의왕시 하남시 용인시 파주시 이천시 안성시 김포시 화성시 광주시 양주시 포천시 여주시 연천군 가평군 양평군".split(" ")},
  {title:"감자 대장군",art:"potato",where:"강원",keys:"춘천시 원주시 강릉시 동해시 태백시 속초시 삼척시 홍천군 횡성군 영월군 평창군 정선군 철원군 화천군 양구군 인제군 고성군51 양양군".split(" ")},
  {title:"어제 오지 그랬슈",art:"yesterday",where:"대전, 세종, 충청",keys:"대전 세종 청주시 충주시 제천시 보은군 옥천군 영동군 증평군 진천군 괴산군 음성군 단양군 천안시 공주시 보령시 아산시 서산시 논산시 계룡시 당진시 금산군 부여군 서천군 청양군 홍성군 예산군 태안군".split(" ")},
  {title:"거시기 통역사",art:"geosigi",where:"광주, 전라",keys:"광주 전주시 군산시 익산시 정읍시 남원시 김제시 완주군 진안군 무주군 장수군 임실군 순창군 고창군 부안군 목포시 여수시 순천시 나주시 광양시 담양군 곡성군 구례군 고흥군 보성군 화순군 장흥군 강진군 해남군 영암군 무안군 함평군 영광군 장성군 완도군 진도군 신안군".split(" ")},
  {title:"가가 가가?",art:"gaga",where:"부산, 대구, 울산, 경상",keys:"부산 기장군 대구 달성군 군위군 울산 울주군 포항시 경주시 김천시 안동시 구미시 영주시 영천시 상주시 문경시 경산시 의성군 청송군 영양군 영덕군 청도군 고령군 성주군 칠곡군 예천군 봉화군 울진군 울릉군 창원시 진주시 통영시 사천시 김해시 밀양시 거제시 양산시 의령군 함안군 창녕군 고성군48 남해군 하동군 산청군 함양군 거창군 합천군".split(" ")},
  {title:"감귤 마스터",art:"tangerine",where:"제주",keys:"제주시 서귀포시".split(" ")},
];
// 팔도는 여기서 전국을 뜻하는 말이다.
export const NATION={title:"팔도 유람",art:"paldo",where:"전국",keys:PROVINCES.flatMap(p=>p.keys)};
const provinceOf=key=>PROVINCES.find(p=>p.keys.includes(key));
export const opened=(province,open)=>province.keys.filter(k=>open.has(k)).length;
export const finished=(province,open)=>opened(province,open)===province.keys.length;
// 이 조각을 담아 막 얻은 칭호. 전국을 다 모았으면 전국 칭호가 먼저다.
export const titleFor=(key,open)=>[NATION,provinceOf(key)].find(p=>finished(p,open))?.title||null;
