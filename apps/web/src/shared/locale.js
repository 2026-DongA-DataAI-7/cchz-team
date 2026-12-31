import supplement from "../locales/supplement.js";
import en from "../locales/en.js";
import ja from "../locales/ja.js";
let lang = "ko";
export const languages = [
  ["ko", "한국어"],
  ["en", "English"],
  ["ja", "日本語"],
];
export const currencies = [
  ["KRW", "₩", "kr"],
  ["USD", "$", "us"],
  ["JPY", "¥", "jp"],
];
export function setLocale(l) {
  lang = languages.some((x) => x[0] === l) ? l : "ko";
  document.documentElement.lang = lang;
  document.title =
    lang === "ko"
      ? "나들이 · 취향이 여행이 되는 곳"
      : lang === "ja"
        ? "ナドゥリ · 好みで選ぶ韓国旅行"
        : "Nadeuri · Explore Korea";
}
export const language = () => lang;
let customTags = new Map();
export function setTagTranslations(tags) {
  customTags = new Map(tags.map((t) => [t.name, t.translations]));
}
export function t(s) {
  if (typeof s !== "string" || lang === "ko") return s;
  const dict = lang === "en" ? en : ja;
  if (customTags.get(s)?.[lang]) return customTags.get(s)[lang];
  const enUS = lang === "en",
    l = (a, b) => (enUS ? a : b);
  const route=s.match(/^(직선 추정|정류장 기준|경로|Straight-line estimate|Route|直線距離の概算|経路) (.+) · 약 (\d+)분$/);
  if(route)return t(route[1])+" "+route[2]+" · "+route[3]+t("분");
  if (Object.hasOwn(supplement, s)) return supplement[s][enUS ? 0 : 1];
  if (Object.hasOwn(dict, s)) return dict[s];
  if (!/[가-힣]/.test(s)) return s;
  let day;
  if ((day = s.match(/^(\d+)년 (\d+)월 (\d+)일$/)))
    return l(
      new Date(Date.UTC(day[1], day[2] - 1, day[3])).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" }),
      `${day[1]}年${day[2]}月${day[3]}日`,
    );
  if ((day = s.match(/^(\d+년 \d+월 \d+일)부터 바꿀 수 있어요\.$/)))
    return l("You can change it from " + t(day[1]) + ".", t(day[1]) + "から変更できます。");
  if (s.trim() !== s)
    return s.replace(/^(\s*)(.*?)(\s*)$/s, (_, a, b, c) => a + t(b) + c);
  let r;
  if ((r=s.match(/^(주문 요청|주문 요청 처리|상품 문의|상품 문의 답변) · (.+)$/))) return t(r[1]+" ·")+" "+r[2];
  if (s.startsWith("예상 금액 ")) return t("예상 금액") + " " + s.slice(6);
  if ((r = s.match(/^(.+)명 예약하고 싶어요\.$/)))
    return l("Book for " + r[1], r[1] + "名で予約したいです。");
  if ((r = s.match(/^([0-9,]+)원$/))) return r[1] + " KRW";
  if ((r = s.match(/^최대 (\d+)장까지 선택하세요\.$/)))
    return l(
      "Select up to " + r[1] + " photos.",
      r[1] + "枚まで選択してください。",
    );

  if ((r = s.match(/^(.+) \/ (팀|인)$/))) return t(r[1]) + " / " + t(r[2]);
  if ((r = s.match(/^(\d+)(팀|자리) 남음$/)))
    return l(
      r[1] + (r[2] === "팀" ? " groups" : " spots") + " left",
      "残り" + r[1] + (r[2] === "팀" ? "組" : "席"),
    );
  if ((r = s.match(/^(\d+\. )(.+)$/))) return r[1] + t(r[2]);
  if ((r = s.match(/^(.+)에 대해 알려줘\.$/)))
    return l("Tell me about " + t(r[1]), t(r[1]) + "について教えてください。");
  if ((r = s.match(/^(서비스 문의|정보 수정) 답변 도착$/)))
    return l("Reply to " + t(r[1]), t(r[1]) + "への返信");
  if ((r = s.match(/^주종: (.+)$/)))
    return (
      l("Drinks: ", "酒類：") +
      r[1]
        .split(", ")
        .map((x) => (x === "청주" ? l("Cheongju", "清酒") : t(x)))
        .join(", ")
    );
  if ((r = s.match(/^(.+) \(시연용\)$/)))
    return t(r[1]) + l(" (Demo)", "（デモ）");
  if ((r = s.match(/^(.+) 여행 코스$/))) return t(r[1]) + " " + t("여행 코스");
  if (s.endsWith(" →")) return t(s.slice(0, -2)) + " →";
  if (s.includes(" → ")) return s.split(" → ").map(t).join(" → ");
  if (s.startsWith("/ ")) return "/ " + t(s.slice(2));
  if (s.startsWith("· ")) return "· " + t(s.slice(2));
  if (s.endsWith(" ·")) return t(s.slice(0, -2)) + " ·";
  if ((r = s.match(/^총 (\d+)곳 · (\d+)명 · 이 브라우저에 자동 저장$/)))
    return l(
      r[1] + " stops · " + r[2] + " guests · Saved in this browser",
      r[1] + "か所・" + r[2] + "名・ブラウザに自動保存",
    );
  if (s.includes(" · ")) return s.split(" · ").map(t).join(" · ");
  if ((r = s.match(/^(.+) (반나절|당일치기|1박 2일|2박 3일)$/)))
    return t(r[1]) + " " + t(r[2]);
  if ((r = s.match(/^(\d+)일차(.*)$/)))
    return l("Day " + r[1], r[1] + "日目") + r[2];
  if ((r = s.match(/^(태그 더보기|내 일정|알림 및 문의 내역) \((\d+)\)$/)))
    return t(r[1]) + " (" + r[2] + ")";
  if ((r = s.match(/^선택 (\d+)개$/)))
    return l(r[1] + " selected", r[1] + "件選択");
  if ((r = s.match(/^(?:방문 )?리뷰 ([\d,+]+)(?:개)?$/)))
    return l(
      r[1] + (r[1] === "1" ? " review" : " reviews"),
      "レビュー " + r[1] + "件",
    );
  if ((r = s.match(/^([0-9.~–-]+)(분|명|장|점|팀|자리|일차|원|개 남음)$/)))
    return (
      r[1] +
      {
        분: l(" min", "分"),
        명: l(r[1] === "1" ? " guest" : " guests", "名"),
        장: l(" photos", "枚"),
        점: l(" stars", "点"),
        팀: l(" groups", "組"),
        자리: l(" spots", "席"),
        원: l(" KRW", "ウォン"),
        "개 남음": l(" left", "個残り"),
      }[r[2]]
    );
  if (
    (r = s.match(
      /^(가장 빠른 시간|1인|팀당|리뷰 사진|장소 사진|사진|출처:|시연 인증번호:|가입 아이디:) +(.+)$/,
    ))
  )
    return t(r[1]) + " " + t(r[2]);
  if ((r = s.match(/^(.+) (상세|둘러보기|확대)$/)))
    return t(r[1]) + " " + t(r[2]);
  if (s.startsWith("#")) return "#" + t(s.slice(1));

  // 숫자가 들어가는 안내. 위의 단위 규칙과 사전에 없는 문장만 둔다.
  if ((r = s.match(/^(\d+)박 (\d+)일$/)))
    return l(`${r[2]} days`, `${r[1]}泊${r[2]}日`);
  if ((r = s.match(/^(검색 결과|지도 표시|위치 미확인) (\d+)곳$/)))
    return {
      "검색 결과": l(`${r[2]} results`, `検索結果 ${r[2]}件`),
      "지도 표시": l(`${r[2]} on the map`, `地図に表示 ${r[2]}件`),
      "위치 미확인": l(`${r[2]} without a location`, `位置未確認 ${r[2]}件`),
    }[r[1]];
  if ((r = s.match(/^좌표 확인 (\d+)\/(\d+)곳$/)))
    return l(`${r[1]} of ${r[2]} located`, `位置確認 ${r[1]}/${r[2]}件`);
  if ((r = s.match(/^읽지 않은 알림 (\d+)개$/)))
    return l(`${r[1]} unread`, `未読 ${r[1]}件`);
  if ((r = s.match(/^(알림|직선) ([\d.,+]+(?: ?k?m)?)$/))) return t(r[1]) + " " + r[2];
  if ((r = s.match(/^기준 위치에서 직선 (.+)$/)))
    return l(r[1] + " from your location (straight line)", "基準位置から直線 " + r[1]);
  if ((r = s.match(/^(.+) \(직선\)$/))) return r[1] + " (" + t("직선") + ")";
  if ((r = s.match(/^(.+) 주소 확인$/)))
    return l("Confirm address: " + r[1], r[1] + "の住所を確認");

  let m;
  if ((m = s.match(/^검색 결과 (\d+)개$/)))
    return lang === "en" ? `${m[1]} results` : `検索結果 ${m[1]}件`;
  if ((m = s.match(/^취향 일치율 (\d+)%$/)))
    return lang === "en" ? `Taste match ${m[1]}%` : `好み一致率 ${m[1]}%`;
  if ((m = s.match(/^(.+) (▴|▾)$/))) return t(m[1]) + " " + m[2];
  if ((m = s.match(/^\+(\d+) 더보기$/))) return `+${m[1]}`;
  return s;
}
export function money(n) {
  if (lang === "ko") return Number(n).toLocaleString("ko-KR") + "원";
  return (
    new Intl.NumberFormat(
      lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "ko-KR",
      { style: "currency", currency: "KRW", maximumFractionDigits: 0 },
    ).format(n) + " KRW"
  );
}
