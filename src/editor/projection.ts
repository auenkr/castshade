import { outer } from "./geometry.ts";
import { lightLevel, wallRGB } from "./lighting.ts";
export const colors = [
  ["Warm white", "#ffcf8a"],
  ["White", "#fffaf4"],
  ["Aqua", "#61eece"],
  ["Blue", "#6ca5ff"],
  ["Violet", "#be92ff"],
  ["Rose", "#ff7396"],
];
export function stops(led: string, height: number, diameter: number) {
  const rgb = led
    .slice(1)
    .match(/../g)!
    .map((c) => parseInt(c, 16));
  return Array.from({ length: 49 }, (_, i) => {
    const at = i / 48;
    const level = lightLevel(at, height, diameter);
    const white = 0.23 * level * level;
    const channels = rgb.map((v, j) =>
      Math.round(wallRGB[j] + level * (v + (255 - v) * white - wallRGB[j])),
    );
    return { at, color: "rgb(" + channels.join(",") + ")" };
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
export function exportPNG(
  mask: HTMLCanvasElement,
  diameter: number,
  led: string,
  height: number,
  artwork: HTMLCanvasElement,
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
  cover.addColorStop(0, "#484343");
  cover.addColorStop(1, "#302d30");
  ctx.fillStyle = cover;
  ctx.beginPath();
  ctx.roundRect(mid - w, mid - w, w * 2, w * 2, w * 0.06);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.78;
  ctx.drawImage(artwork, mid - w, mid - w, 2 * w, 2 * w);
  ctx.restore();
  ctx.strokeStyle = "#ffffff22";
  ctx.lineWidth = size / 1000;
  ctx.stroke();
  c.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Shadowform-4K.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}
