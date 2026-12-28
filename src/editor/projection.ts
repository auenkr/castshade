import { front, outer, plate } from "./geometry.ts";
import { arm, cornerWay, ledFor, wallLux, type Corner } from "./led.ts";
import { exposure, lightLevel, wallRGB } from "./lighting.ts";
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
  const rgb = channels(led),
    { beam } = ledFor(led);
  return Array.from({ length: 49 }, (_, i) => {
    const at = i / 48;
    const color = lit(rgb, lightLevel(at, height, diameter, beam));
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
// The openings of a front picture show the inside of the wall plate, which the LED
// lights directly. Matte black plastic is assumed to reflect 5% of the light and
// the wall 80%. This is the light on the wall that looks as bright, in lux.
// tests/frontLight.test.ts traces it through the exported parts.
export const plateLux = (
  radius: number,
  height: number,
  curve?: readonly number[],
) => (wallLux(radius, height - plate, curve) * 0.05) / 0.8;
// What someone in front of the box sees through the openings, in the color of the
// LED and at the exposure of the wall. The LED arm stands in front of the plate and
// its dark back crosses the picture.
export function tint(
  led: string,
  height: number,
  openings: number[][][],
  corner?: Corner,
) {
  const c = document.createElement("canvas"),
    size = (c.width = c.height = 1536),
    mid = size / 2,
    scale = mid / front.half; // pixels per mm
  const ctx = c.getContext("2d")!;
  const rgb = channels(led),
    end = front.half * Math.SQRT2;
  const { beam } = ledFor(led);
  const lamp = ctx.createRadialGradient(mid, mid, 0, mid, mid, end * scale);
  for (let i = 0; i <= 16; i++) {
    const lux = plateLux((i / 16) * end, height, beam);
    lamp.addColorStop(i / 16, `rgb(${lit(rgb, exposure(lux)).join(",")})`);
  }
  ctx.beginPath();
  for (const loop of openings) {
    loop.forEach(([x, y], i) =>
      ctx[i ? "lineTo" : "moveTo"](mid + x * scale, mid - y * scale),
    );
    ctx.closePath();
  }
  ctx.fillStyle = lamp;
  ctx.fill("evenodd");
  if (corner) {
    const [x, y] = cornerWay(corner);
    ctx.globalCompositeOperation = "source-atop";
    ctx.strokeStyle = `rgb(${wallRGB.join(",")})`;
    ctx.lineWidth = arm.width * scale;
    ctx.beginPath();
    ctx.moveTo(mid, mid);
    ctx.lineTo(mid + x * mid, mid - y * mid);
    ctx.stroke();
  }
  return c;
}
export function exportPNG(
  mask: HTMLCanvasElement,
  diameter: number,
  led: string,
  height: number,
  corner: Corner,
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
      tint(led, height, openings, corner),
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
