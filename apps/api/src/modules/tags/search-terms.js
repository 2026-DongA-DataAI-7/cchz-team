import { readFileSync } from "node:fs";
export const localeAliases = JSON.parse(readFileSync(new URL("../../../../../data/dictionaries/locale-aliases.json", import.meta.url), "utf8"));
export const aliases = { 도예: "도자기", 숙박: "한옥", 나전: "나전칠기", 막걸리: "막걸리", 술: "전통주" };
