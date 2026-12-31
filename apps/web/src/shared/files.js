// Re-encode selected photos in the browser. Never accept remote HTML or SVG uploads.
export async function picture(file,maximum=1100) {
  if (
    !file ||
    !/^image\/(png|jpeg|webp)$/.test(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error("10MB 이하 JPG, PNG, WebP를 선택하세요.");
  const bitmap = await createImageBitmap(file),
    canvas = document.createElement("canvas"),
    ratio = Math.min(1, maximum / Math.max(bitmap.width, bitmap.height));
  canvas.width = bitmap.width * ratio;
  canvas.height = bitmap.height * ratio;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}
