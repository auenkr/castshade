import { isDark, N } from "./geometry.ts";

// The decal is independent of the seven opaque parts and the optical mask.
export function shadowCover(
  pixels: Uint8ClampedArray,
  threshold: number,
  inverse: boolean,
) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d")!;
  const frame = ctx.createImageData(N, N);
  for (let i = 0; i < pixels.length; i += 4) {
    const ink = isDark(pixels, i, threshold, inverse);
    frame.data[i] = ink ? 40 : 248;
    frame.data[i + 1] = ink ? 37 : 244;
    frame.data[i + 2] = ink ? 36 : 235;
    frame.data[i + 3] = 255;
  }
  ctx.putImageData(frame, 0, 0);
  return canvas;
}

export async function customCover(file: File) {
  if (
    !file.type.startsWith("image/") ||
    !file.size ||
    file.size > 32 * 1024 * 1024
  )
    throw Error("Choose an image up to 32 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw Error();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = N;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f8f4eb";
    ctx.fillRect(0, 0, N, N);
    const factor = N / Math.max(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * factor,
      h = image.naturalHeight * factor;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (N - w) / 2, (N - h) / 2, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
