const imagePrefix = "data:image/jpeg;base64,";
const maxEncodedLength = 42668;

export function isChatImage(value) {
  if (typeof value !== "string" || !value.startsWith(imagePrefix)) return false;
  const payload = value.slice(imagePrefix.length);
  return (
    payload.length <= maxEncodedLength &&
    payload.length % 4 === 0 &&
    payload.startsWith("/9j/") &&
    !/[^A-Za-z0-9+/]/.test(payload.replace(/={1,2}$/, ""))
  );
}

export async function prepareImage(file) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  ) {
    throw new Error("請選擇 12 MB 以下的 PNG、JPEG 或 WebP 圖片");
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 24_000_000) {
      throw new Error("圖片尺寸過大，請先縮小");
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    for (const limit of [1200, 900, 640, 400, 240]) {
      const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.84, 0.65, 0.48]) {
        const image = canvas.toDataURL("image/jpeg", quality);
        if (isChatImage(image)) return image;
      }
    }
    throw new Error("無法縮小圖片，請選擇較小的圖片");
  } finally {
    bitmap.close();
  }
}
