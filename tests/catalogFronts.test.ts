import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { designs } from "../src/catalog.ts";
import { fronts } from "../src/editor/fronts/index.ts";
import { readCover } from "../src/editor/front.ts";
import { front } from "../src/editor/geometry.ts";
import { partNames, withPicture } from "../src/editor/model.ts";
import { frameSolids } from "../scripts/frame.ts";

const { wasm, openCover } = await frameSolids();
const blank = partNames.map(
  () =>
    new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()),
);
const square = wasm.CrossSection.square([120, 120], true);
const hub = wasm.CrossSection.circle(front.hub - 0.05, 64);

test("catalog designs have distinct fronts", () => {
  assert.equal(
    new Set(designs.map((design) => design.front)).size,
    designs.length,
  );
});

for (const design of designs) {
  test(`${design.id}: connected cover, supported LED ring and matching preview`, async () => {
    assert.ok(design.front);
    const source = await fronts[design.front]();
    const cover = readCover(source.cover);
    withPicture(blank, cover);
    const solid = new wasm.Manifold(
      new wasm.Mesh({
        numProp: 3,
        vertProperties: new Float32Array(cover.position),
        triVerts: new Uint32Array(cover.index),
      }),
    );
    assert.equal(solid.status(), "NoError");
    assert.equal(solid.decompose().length, 1);
    const section = solid.slice(front.face / 2);
    const cut = square.subtract(section);
    const shown = new wasm.CrossSection(
      cover.openings.map((loop) =>
        loop.map(([horizontal, vertical]) => [-horizontal, vertical]),
      ),
    );
    assert.ok(cut.area() > 250);
    assert.ok(cut.subtract(shown).area() + shown.subtract(cut).area() < 0.2);
    assert.ok(
      Math.abs(openCover.volume() - solid.volume() - cut.area() * front.face) <
        1,
    );
    assert.ok(
      hub.subtract(section).isEmpty(),
      `lost hub area: ${hub.subtract(section).area()}`,
    );
    const support = section
      .offset(-1, "Round", 2, 24)
      .decompose()
      .find((piece) => piece.intersect(hub).area() > 0);
    assert.ok(
      support && support.bounds().max[0] > 55,
      "LED needs a 2 mm path to the rim",
    );
    const radius = front.bar / 2 - 0.05;
    const printable = section
      .offset(-radius, "Round", 2, 24)
      .offset(radius + 0.02, "Round", 2, 24);
    for (const tip of section.subtract(printable).decompose())
      assert.ok(tip.area() < 0.1, `thin section: ${tip.area()} mm²`);
    solid.delete();
  });
}
