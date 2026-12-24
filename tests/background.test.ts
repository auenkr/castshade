import { test } from "node:test";
import assert from "node:assert/strict";
import { borderMask } from "../src/editor/background.ts";

test("flat background removal preserves a similarly bright subject and the original pixels", () => {
  const data = new Uint8ClampedArray(5 * 5 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([255, 0, 0, 255], i);
  data.set([0, 130, 0, 255], 4 * 12);
  data.set([244, 0, 0, 255], 4 * 13);
  const before = data.slice();
  const mask = borderMask(data, 5)!;
  assert.equal(mask[0], 0);
  assert.equal(mask[12], 255);
  assert.ok(mask[13] > 0 && mask[13] < 128);
  assert.deepEqual(data, before);
});

test("blank backgrounds are distinct from images needing subject detection", () => {
  const data = new Uint8ClampedArray(5 * 5 * 4).fill(255);
  assert.equal(borderMask(data, 5), null);
  for (let i = 0; i < data.length; i += 4) data[i] = i;
  assert.equal(borderMask(data, 5), undefined);
});
