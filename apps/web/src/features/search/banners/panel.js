import { h, btn } from "../../../shared/ui.js";
import { recommendations } from "./data.js";
export function Suggestions({ s, plan, themeSearch, picks }) {
  const { theme, region, stops } = picks || recommendations(s);
  if (!theme && !stops) return null;
  const img = (name) =>
    h("img", { src: "/assets/" + name + ".jpg", alt: "여행 테마 참고 이미지" });
  return h(
    "aside",
    { className: "suggestions", "aria-label": "추천 여행" },
    stops &&
      h(
        "section",
        null,
        img("hero"),
        h(
          "div",
          null,
          h("small", null, "추천 일정"),
          h("h3", null, region + " 여행 코스"),
          h(
            "p",
            null,
            stops
              .slice(0, 2)
              .map((x) => x.name.replace(region + " ", ""))
              .join(" → "),
          ),
          h(
            "div",
            { className: "durations" },
            ...["반나절", "당일치기"]
              .slice(0, stops.length >= 3 ? 2 : 1)
              .map((v, i) =>
                btn(
                  v,
                  () =>
                    plan({
                      region: stops[0].regionKeys.includes(region)
                        ? region
                        : stops[0].region,
                      duration: v,
                      stops: stops.slice(0, i ? 4 : 2),
                    }),
                  "btn",
                  { key: v },
                ),
              ),
          ),
        ),
      ),
    theme &&
      h(
        "button",
        { className: "theme-link", onClick: () => themeSearch(theme.category) },
        img(theme.image),
        h(
          "div",
          null,
          h(
            "small",
            null,
            (s.region === "전체" ? "" : s.region + " · ") + theme.label,
          ),
          h("h3", null, theme.title + " →"),
        ),
      ),
  );
}
