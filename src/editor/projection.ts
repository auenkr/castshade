import { front, outer } from "./geometry.ts";
import { exposure, lightLevel, wallRGB } from "./lighting.ts";
export const colors = [
  ["Warm white", "#ffcf8a"],
  ["White", "#fffaf4"],
  ["Aqua", "#61eece"],
  ["Blue", "#6ca5ff"],
  ["Violet", "#be92ff"],
  ["Rose", "#ff7396"],
];
// The color of a surface that shows the LED's light at this level, from 0 to 1.
const channels = (color: string) =>
  color
    .slice(1)
    .match(/../g)!
    .map((c) => parseInt(c, 16));
function lit(rgb: number[], level: number) {
  const white = 0.23 * level * level;
  return rgb.map((v, j) =>
    Math.round(wallRGB[j] + level * (v + (255 - v) * white - wallRGB[j])),
  );
}
export function stops(led: string, height: number, diameter: number) {
  const rgb = channels(led);
  return Array.from({ length: 49 }, (_, i) => {
    const at = i / 48;
    const color = lit(rgb, lightLevel(at, height, diameter));
    return { at, color: `rgb(${color.join(",")})` };
  });
}
export function gradient(led: string, height: number, diameter: number) {
  return (
    "radial-gradient(closest-side," +
    stops(led, height, diameter)
      .map((s) => s.color + " " + s.at * 100 + "%")
      .join(",") +
    ")"
  );
}
// Light that reaches the tracing paper behind the front picture, in lux, every
// 10 mm from the middle. tests/frontLight.test.ts traces it through the exported
// parts. The first value is for the hole around the post, which the cover
// hides. The last one lies past the corners and only continues the trend.
export const frontLux = [5.5, 8.7, 8.4, 8, 7.2, 6.4, 5.5, 4.5, 3.5];
// Tracing paper is assumed to pass 60% of the light and the wall to reflect 80%.
const paper = 0.6 / 0.8;
// The evenly lit paper in the color of the LED, at the exposure of the wall. With
// the outlines of the openings, only the light that leaves through them.
export function tint(led: string, openings?: number[][][]) {
  const c = document.createElement("canvas"),
    size = (c.width = c.height = 1536),
    mid = size / 2,
    scale = mid / front.half; // pixels per mm
  const ctx = c.getContext("2d")!;
  const rgb = channels(led),
    end = 10 * (frontLux.length - 1);
  const lamp = ctx.createRadialGradient(mid, mid, 0, mid, mid, end * scale);
  frontLux.forEach((lux, i) =>
    lamp.addColorStop(
      i / (frontLux.length - 1),
      `rgb(${lit(rgb, exposure(lux * paper)).join(",")})`,
    ),
  );
  ctx.fillStyle = lamp;
  if (!openings) ctx.fillRect(0, 0, size, size);
  else {
    ctx.beginPath();
    for (const loop of openings) {
      loop.forEach(([x, y], i) =>
        ctx[i ? "lineTo" : "moveTo"](mid + x * scale, mid - y * scale),
      );
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  return c;
}
export function exportPNG(
  mask: HTMLCanvasElement,
  diameter: number,
  led: string,
  height: number,
  openings?: number[][][],
) {
  const c = document.createElement("canvas");
  const size = mask.width,
    mid = size / 2,
    r = mid * 0.94;
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#191719";
  ctx.fillRect(0, 0, size, size);
  const lamp = ctx.createRadialGradient(mid, mid, 0, mid, mid, r);
  stops(led, height, diameter).forEach((s) => lamp.addColorStop(s.at, s.color));

  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mask, mid - r, mid - r, 2 * r, 2 * r);
  const w = (2 * r * outer) / diameter;
  const cover = ctx.createLinearGradient(mid - w, mid - w, mid + w, mid + w);
  cover.addColorStop(0, openings ? "#312e31" : "#484343");
  cover.addColorStop(1, openings ? "#262326" : "#302d30");
  ctx.fillStyle = cover;
  ctx.beginPath();
  ctx.roundRect(mid - w, mid - w, w * 2, w * 2, w * 0.06);
  ctx.fill();
  ctx.strokeStyle = "#ffffff22";
  ctx.lineWidth = size / 1000;
  ctx.stroke();
  if (openings) {
    const half = (w * front.half) / outer;
    ctx.drawImage(
      tint(led, openings),
      mid - half,
      mid - half,
      2 * half,
      2 * half,
    );
  }
  c.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Castshade-4K.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}
