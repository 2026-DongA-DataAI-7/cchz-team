import "./fixture-env.js";
import { readFileSync } from "node:fs";
import { search } from "../apps/api/src/modules/search/index.js";
import { snapshot } from "../apps/api/src/infrastructure/snapshot.js";
const cases = JSON.parse(
  readFileSync(new URL("./golden.json", import.meta.url), "utf8"),
);
let p = 0,
  m = 0,
  n = 0,
  emptyOk = 0,
  emptyN = 0,
  all = 0;
for (const { expected, ...query } of cases) {
  const r = await search(query),
    ids = r.results.slice(0, 5).map((x) => x.id),
    hits = ids.filter((x) => expected.includes(x)).length;
  let ok;
  if (expected.length) {
    p += hits / 5;
    const first = ids.findIndex((x) => expected.includes(x));
    m += first < 0 ? 0 : 1 / (first + 1);
    n++;
    ok =
      expected.every((x) => ids.includes(x)) &&
      ids.every((x) => expected.includes(x));
  } else {
    emptyN++;
    ok = ids.length === 0;
    if (ok) emptyOk++;
  }
  all += Number(ok);
  console.log(
    ok ? "PASS" : "CHECK",
    query.q,
    query.category || "",
    ids.join(","),
  );
}
console.log(
  JSON.stringify(
    {
      cases: cases.length,
      exactTop5: all,
      precisionAt5: +(p / n).toFixed(4),
      MRR_at5: +(m / n).toFixed(4),
      answerable: n,
      emptyAccuracy: emptyOk + "/" + emptyN,
      version: snapshot().version,
      note: "P@5 denominator fixed at 5; sparse synthetic smoke set, not independent relevance judgement. Ads excluded.",
    },
    null,
    2,
  ),
);
if (all !== cases.length) process.exitCode = 1;
