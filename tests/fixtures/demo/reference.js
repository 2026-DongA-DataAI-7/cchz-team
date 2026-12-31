// Prototype-only illustrations. Never attribute this material to the business or the public dataset.
export function illustrate(p) {
  if (p.cover || p.image || p.photos?.length || p.partnerProvided) return p;
  if (p.id === "demo-g2")
    return {
      ...p,
      gallery: Array.from(
        { length: 5 },
        (_, i) => "/assets/studio" + i + ".png",
      ),
      imageSource: p.imageSource || "시연용 참고 이미지",
    };
  if (p.category !== "전통주") return p;
  const seed =
    p.id === "demo-g5"
      ? 0
      : p.id === "BR0001"
        ? 2
        : Number(p.id.replace(/\D/g, "")) || 0;
  const variants =
    p.id === "demo-g5"
      ? [0]
      : p.id === "demo-t2"
        ? [2]
        : /과실|와인/.test(p.description)
          ? [1, 2]
          : /탁주|막걸리/.test(p.description)
            ? [0, 2, 3]
            : [3, 2];
  return {
    ...p,
    image: "brew" + variants[seed % variants.length],
    imageSource: p.imageSource || "시연용 참고 이미지",
    reference: true,
  };
}
