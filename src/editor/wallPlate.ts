import { front, mountSpacing, outer } from "./geometry.ts";
import { wire } from "./led.ts";

export const mount = { entry: 9.6, slot: 4.6, travel: 10 } as const;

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
      <path d="M${-outer} ${(groove - wire.exit / 2).toFixed(2)}h${2 * outer}m0 ${wire.exit}h${-2 * outer}" fill="none" stroke="#777" stroke-width=".2"/>
      <text y="${(groove + 0.8).toFixed(2)}" font-size="2">wire groove</text>
      <text y="${(groove - 4).toFixed(2)}" font-size="2.8">To hide the wires, drill up to Ø6 on this groove</text>
    </g>
    <path d="M60 146v4m0 -2h20m0 -2v4" fill="none" stroke="#111" stroke-width=".3"/>
    <text x="70" y="155" font-size="3">20 mm scale check</text>
  </g>
</svg>`;
}

// The two sheets behind a front picture, on one A4 page.
export function paperTemplate() {
  const { card, sheet } = front;
  const c = card.half,
    k = c - card.corner,
    s = sheet.half;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">
  <rect width="210" height="297" fill="white"/>
  <g font-family="sans-serif" text-anchor="middle" fill="#252525">
    <text x="105" y="12" font-size="4" font-weight="bold">Castshade · Paper template</text>
    <text x="105" y="18" font-size="3">Print at 100% and check the scale before use</text>
    <g transform="translate(105 82)">
      <path d="M${k} ${-c}L${c} ${-k}V${k}L${k} ${c}H${-k}L${-c} ${k}V${-k}L${-k} ${-c}Z" fill="none" stroke="#111" stroke-width=".25"/>
      <text y="-1" font-size="3.5">White card</text>
      <text y="5" font-size="3">${2 * c} × ${2 * c} mm, for the wall plate</text>
    </g>
    <g transform="translate(105 200)">
      <rect x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" fill="none" stroke="#111" stroke-width=".25"/>
      <circle r="${sheet.hole}" fill="none" stroke="#111" stroke-width=".25"/>
      <text y="14" font-size="3.5">Tracing paper</text>
      <text y="20" font-size="3">${2 * s} × ${2 * s} mm with a Ø${2 * sheet.hole} mm hole, for the front cover</text>
    </g>
    <path d="M95 268v4m0 -2h20m0 -2v4" fill="none" stroke="#111" stroke-width=".3"/>
    <text x="105" y="277" font-size="3">20 mm scale check</text>
  </g>
</svg>`;
}
