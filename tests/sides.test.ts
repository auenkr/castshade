import { test } from "node:test";
import assert from "node:assert/strict";
import { cols, design, N } from "../src/editor/geometry.ts";
import { rankDesigns } from "../src/editor/autoHeight.ts";
import { assembly, parts } from "../src/editor/model.ts";
import { compare, simulate } from "../src/editor/simulator.ts";
import {
  arrange,
  binarize,
  isOriginal,
  originalSides,
  rotate,
  swapSides,
} from "../src/editor/sides.ts";

function draw(inside: (x: number, y: number) => boolean) {
  const pixels = new Uint8ClampedArray(N * N * 4).fill(255);
  for (let i = 0; i < N * N; i++)
    if (inside((i % N) / N - 0.5, 0.5 - Math.floor(i / N) / N))
      pixels.fill(0, 4 * i, 4 * i + 3);
  return pixels;
}
const main = draw(
  (x, y) =>
    (Math.abs(x + 0.08) < 0.04 && y > 0.05 && y < 0.36) ||
    (Math.abs(y - 0.05) < 0.03 && x > 0 && x < 0.4) ||
    Math.hypot(x + 0.25, y + 0.2) < 0.09,
);
const other = draw((x, y) => Math.hypot(x, y - 0.24) < 0.07);
const build = (sides: typeof originalSides) => {
  const { sides: panels, target } = arrange(main, sides);
  const box = design(target, 128, false, 90, 750, panels);
  return { box, target };
};

test("rotation is a clockwise quarter turn and swapping keeps all four sides", () => {
  assert.deepEqual(rotate(rotate(main, 1), 3), main);
  assert.deepEqual(rotate(rotate(main, 1), 1), rotate(main, 2));
  const swapped = swapSides(originalSides, 0, 3);
  assert.deepEqual(swapped.order, [3, 1, 2, 0]);
  assert.ok(isOriginal(swapSides(swapped, 0, 0)));
  assert.deepEqual(arrange(main, originalSides).target, main);
  const soft = main.map((v, i) => (i % 4 === 3 ? 255 : v ? 200 : 90));
  assert.deepEqual(binarize(soft, 128, false), main);
});
test("a swapped side is the same printed part and casts its shadow in the new position", () => {
  const first = build(originalSides).box;
  const { box, target } = build(swapSides(originalSides, 0, 1));
  const [before, after] = [parts(first), parts(box)];
  const bytes = (o: (typeof before)[number]) =>
    Buffer.concat(
      [o.geometry.getAttribute("position").array, o.geometry.index!.array].map(
        (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength),
      ),
    );
  const same = (a: number, b: number) =>
    assert.ok(bytes(before[a]).equals(bytes(after[b])), `${a} and ${b} differ`);
  same(2, 3);
  same(3, 2);
  same(4, 4);
  same(5, 5);
  const score = (items: typeof before, image: Uint8ClampedArray) =>
    compare(
      simulate(assembly(items, 90, false), 90, 750),
      image,
      128,
      false,
      90,
      750,
    ).overlap;
  const [original, swapped, wrong] = [
    score(before, main),
    score(after, target),
    score(after, main),
  ];
  assert.ok(Math.abs(swapped - original) < 0.01, `${original} ${swapped}`);
  assert.ok(wrong < swapped - 0.2, `${wrong} ${swapped}`);
});
test("new artwork changes only its own side and follows it to another position", () => {
  const first = build(originalSides).box;
  const custom = {
    ...originalSides,
    art: [{ name: "other", pixels: other }],
  };
  const { box, target } = build(custom);
  assert.notDeepEqual(box.panels[0].cells, first.panels[0].cells);
  assert.deepEqual(box.panels.slice(1), first.panels.slice(1));
  const at = (p: Uint8ClampedArray, x: number, y: number) =>
    p[4 * (Math.round((0.5 - y) * N) * N + Math.round((x + 0.5) * N))];
  assert.equal(at(target, 0, 0.24), 0);
  const moved = build(swapSides(custom, 2, 0));
  assert.equal(at(moved.target, 0, -0.24), 0);
  assert.deepEqual(moved.box.panels[2].cells, box.panels[0].cells);
  assert.equal(box.panels[0].cells.length % cols, 0);
  // Hold the LED distance so that sides already printed still fit.
  const { sides } = arrange(main, custom);
  const ranked = rankDesigns(target, 128, false, 750, sides, 78);
  assert.deepEqual(
    ranked.map((r) => r.box.height),
    [78],
  );
});
