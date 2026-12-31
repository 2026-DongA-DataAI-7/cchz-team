import {t} from "../shared/locale.js";
import { C, h, btn, SafeImage, photoCredit, photoFallback } from "../shared/ui.js";
function frame(src, index, place, eager=false) {
  return h(SafeImage,{key:src,src,alt:t("사진")+" "+(index+1),eager,fallback:photoFallback(place)});
}
export class Gallery extends C {
  state = { i: null };
  componentDidMount() {
    this.key = (e) => {
      if (this.state.i === null) return;
      if (e.key === "Escape") this.close();
      if (e.key === "ArrowLeft") this.move(-1);
      if (e.key === "ArrowRight") this.move(1);
    };
    window.addEventListener("keydown", this.key);
  }
  componentWillUnmount() {
    window.removeEventListener("keydown", this.key);
  }
  close() {
    this.setState({ i: null });
    this.trigger?.focus();
  }
  move(n) {
    this.setState((s) => ({ i: (s.i + n + this.length) % this.length }));
  }
  render() {
    const { place: p, photos = [] } = this.props,
      i = this.state.i;
    const assets = p.gallery?.length
      ? [...p.gallery]
      : [
          p.cover ||
            (p.image ? "/assets/" + p.image + ".jpg" : null),
        ].filter(Boolean);
    assets.push(
      ...(p.photos || []),
      ...(p.products || []).map((x) => x.image).filter(Boolean),
    );
    const images = assets.length ? assets : photos;
    const label = this.props.product?t("상품 사진"):p.reference
      ? "시연용 참고 이미지"
      : p.imageSource ||
        (p.demo || !p.image ? "시연용 참고 이미지" : "공공데이터 사진");
    const labelFor=src=>{
      const credit=photoCredit(p,src);
      return credit?[t(credit.reference?"참고 이미지":"사진"),credit.source].filter(Boolean).join(" · "):label;
    };
    const owner = this.props.product ? { group: "스토어" } : p;
    this.length = images.length;
    if (!images.length) return null;
    return h(
      "div",
      { className: "gallery" },
      h(
        "div",
        { className: this.props.product?"storeThumbs":"mosaic tiles-" + Math.min(5, images.length) },
        ...images.slice(0, 5).map((x, j) =>
          btn(
            [
              frame(x, j, owner),
              j === 0 && !this.props.product &&
                h(
                  "span",
                  null,
                  (assets.length ? labelFor(x) : "리뷰 사진") +
                    " · " +
                    images.length +
                    "장",
                ),
              j === 4 &&
                images.length > 5 &&
                h("span", {className:"photoMore"}, "+" + (images.length - 5)),
            ],
            (e) => {
              this.trigger = e.currentTarget;
              this.props.select?.(j);
              this.setState({ i: j });
            },
            "tile",
            { key: j, "aria-label": t("사진 크게 보기")+" "+(j+1)+" / "+images.length },
          ),
        ),
      ),
      p.photoCredits?.length>0&&h("div",{className:"photo-credits"},
        ...p.photoCredits.filter(c=>images.includes(c.url)).map((c,j)=>h("small",{key:c.url},t("사진")+" "+(images.indexOf(c.url)+1)+" · "+[c.source,c.rights||t("이용 조건 미확인")].filter(Boolean).join(" · ")))),
      i !== null &&
        i < images.length &&
        (ReactDOM.createPortal || ReactDOM.unstable_createPortal)(
          h(
            "div",
            {
              className: "viewer",
              role: "dialog",
              "aria-modal": true,
              "aria-label": t("사진 크게 보기"),
              onClick: () => this.close(),
            },
            h(
              "div",
              { onClick: (e) => e.stopPropagation() },
              frame(images[i], i, owner, true),
              h(
                "div",
                { className: "viewer-tools" },
                images.length > 1 && btn("‹ "+t("이전 사진"), () => this.move(-1)),
                h(
                  "strong",
                  null,
                  i +
                    1 +
                    " / " +
                    images.length +
                    " · " +
                    (i >= assets.length ? "리뷰 사진" : labelFor(images[i])),
                ),
                images.length > 1 && btn(t("다음 사진")+" ›", () => this.move(1)),
                btn(t("닫기"), () => this.close(), "btn", { autoFocus: true }),
              ),
            ),
          ),
          document.body,
        ),
    );
  }
}
