// Use the dominant border color for logos and illustrations. Unlike a
// brightness cutoff this keeps foreground colors with similar luminance.
export function borderMask(pixels: Uint8ClampedArray, size: number) {
  const counts = new Map<number, number>();
  let most = 0,
    background = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (x && y && x < size - 1 && y < size - 1) continue;
      const i = 4 * (y * size + x);
      if (pixels[i + 3] < 128) continue;
      const rgb = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
      const count = (counts.get(rgb) ?? 0) + 1;
      counts.set(rgb, count);
      if (count > most) {
        most = count;
        background = rgb;
      }
    }
  if (most < (size - 1) * 2) return;
  const mask = new Uint8ClampedArray(size * size);
  let kept = 0;
  for (let i = 0; i < mask.length; i++) {
    const delta = Math.max(
      Math.abs(pixels[i * 4] - (background >> 16)),
      Math.abs(pixels[i * 4 + 1] - ((background >> 8) & 255)),
      Math.abs(pixels[i * 4 + 2] - (background & 255)),
    );
    mask[i] = ((delta - 6) * 255) / 22;
    if (mask[i] >= 128) kept++;
  }
  return kept ? mask : null;
}
