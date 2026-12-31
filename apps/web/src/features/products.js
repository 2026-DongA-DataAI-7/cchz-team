import {Post} from "./postEditor.js";
import { h, SafeImage, photoFallback } from "../shared/ui.js";
export function Products({ rows, category }) {
  return h(
    "div",
    null,
    ...rows.map((r, i) =>
      h(
        "article",
        { key: i, className: "product39" },
        h(SafeImage, {
          src: r.image,
          alt: r.title,
          fallback: photoFallback({ group: r.storeId ? "스토어" : category }),
        }),
        h(
          "div",
          null,
          h("small", null, r.type),
          h("h3", null, r.storeId?h("a",{href:"/#store-"+encodeURIComponent(r.storeId)},r.title):r.title),
          (r.description||r.blocks?.length) && h(Post,{item:r}),
          [
            [r.price, "원"],
            [r.stock, "개 남음"],
            [r.duration, "분"],
          ]
            .filter(([v]) => v != null && v !== "")
            .map(([v, u]) => Number(v).toLocaleString() + u)
            .join(" · "),
        ),
      ),
    ),
  );
}
