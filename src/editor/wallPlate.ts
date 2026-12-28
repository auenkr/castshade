import { mountSpacing, outer } from "./geometry.ts";
import { wire } from "./led.ts";

// A cap over each screw slot stops the lit wall from showing through a front
// picture. The screw head slides in the room below it.
export const mount = {
  entry: 9.6,
  slot: 4.6,
  travel: 10,
  cap: { room: 4.6, wall: 1 },
} as const;

export function mountingTemplate() {
  const centers = [-mountSpacing / 2, mountSpacing / 2];
  const groove = wire.radius * Math.SQRT1_2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="140mm" height="160mm" viewBox="0 0 140 160">
  <rect width="140" height="160" fill="white"/>
  <g font-family="sans-serif" text-anchor="middle" fill="#252525">
    <text x="70" y="7" font-size="4" font-weight="bold">Castshade · Wall template</text>
    <text x="70" y="13" font-size="3">Print at 100% and check the scale before use</text>
    <g transform="translate(70 79)">
      <rect x="${-outer}" y="${-outer}" width="${2 * outer}" height="${2 * outer}" fill="none" stroke="#777" stroke-width=".25" stroke-dasharray="2 1"/>
      <text y="-23" font-size="3">↑ TOP</text>
      <path d="M${centers[0]} -6v-5h${mountSpacing}v5" stroke="#777" stroke-width=".2" fill="none"/>
      <text y="-13" font-size="3.5">${mountSpacing} mm</text>
      ${centers.map((x) => `<g transform="translate(${x} 0)" fill="none" stroke="#111" stroke-width=".25"><circle r="2"/><path d="M-4 0h8M0 -4v8"/></g>`).join("")}
      <text y="12" font-size="3.1">Level and mark both centers</text>
      <text y="19" font-size="2.8">Leave room above to lift off the box</text>
      ${[-groove, groove].map((y) => `<path d="M${-outer} ${(y - wire.exit / 2).toFixed(2)}h${2 * outer}m0 ${wire.exit}h${-2 * outer}" fill="none" stroke="#777" stroke-width=".2"/><text y="${(y + 0.8).toFixed(2)}" font-size="2">wire groove</text>`).join("\n      ")}
      <text y="${(groove - 4).toFixed(2)}" font-size="2.8">To hide the wires, drill up to Ø6 on the groove that you use</text>
    </g>
    <path d="M60 146v4m0 -2h20m0 -2v4" fill="none" stroke="#111" stroke-width=".3"/>
    <text x="70" y="155" font-size="3">20 mm scale check</text>
  </g>
</svg>`;
}
