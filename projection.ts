import { outer } from "./geometry";
export const colors = [
  ["Warm white", "#ffcf8a"],
  ["White", "#fffaf4"],
  ["Aqua", "#61eece"],
  ["Blue", "#6ca5ff"],
  ["Violet", "#be92ff"],
  ["Rose", "#ff7396"],
];
export function stops(led: string) {
  const rgb = led
    .slice(1)
    .match(/../g)!
    .map((c) => parseInt(c, 16));
  return [
    [0, 1, 0.32],
    [0.44, 1, 0.1],
    [0.75, 0.78, 0],
    [1, 0.42, 0],
  ].map(([at, mix, white]) => {
    const v = rgb.map((c) => Math.round(mix * (c + (255 - c) * white)));
    return { at, color: "rgb(" + v.join(",") + ")" };
  });
}
export function gradient(led: string) {
  return (
    "radial-gradient(closest-side," +
    stops(led)
      .map((s) => s.color + " " + s.at * 100 + "%")
      .join(",") +
    ")"
  );
}
export function exportPNG(
  mask: HTMLCanvasElement,
  diameter: number,
  led: string,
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
  stops(led).forEach((s) => lamp.addColorStop(s.at, s.color));
  ctx.beginPath();
  ctx.arc(mid, mid, r, 0, Math.PI * 2);
  ctx.clip();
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
