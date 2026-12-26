// Builds the parts that do not depend on the shadow: the wall plate and the
// front cover. scripts/front.mjs cuts a picture into the open cover.
// Run `pnpm frame` after changing a joint dimension.
import Module, { type Manifold } from "manifold-3d";
import { writeFile } from "node:fs/promises";
import {
  R,
  front,
  joint,
  key,
  latch,
  lid,
  mountSpacing,
  outer,
  plate,
} from "../src/editor/geometry.ts";
import { ledSpec, stackDepth, wire } from "../src/editor/led.ts";
import { mount } from "../src/editor/wallPlate.ts";

export async function frameSolids() {
  const wasm = await Module();
  wasm.setup();
  const { cube, cylinder, extrude, union } = wasm.Manifold;
  const box = (x: number, y: number, z: number, at: [number, number, number]) =>
    cube([x, y, z]).translate(at);
  const block = (r: number, h: number, z: number) =>
    box(2 * r, 2 * r, h, [-r, -r, z]);
  const rod = (r: number, h: number, x: number, y: number, z: number) =>
    cylinder(h, r, r, 64).translate([x, y, z]);
  // The sides plug into this ring. All sockets are closed at the back, so no
  // light leaves through a joint.
  function rim() {
    const r = R - joint.clearance;
    const { fit, pocket } = joint;
    // Profiles use [depth into the ring, height above the plate].
    const socket = (x: number, width: number, profile: [number, number][]) =>
      extrude([profile], width + 2 * fit)
        .rotate([90, 0, -90])
        .translate([x + width / 2 + fit, r, plate]);
    const { barb, lip, floor, release } = latch;
    // The barb rests on this slope with the strip still slightly bent.
    const back =
      barb[1][0] + barb[0][1] - lip - joint.clearance + latch.preload;
    const sockets = union([
      ...[-key.x, key.x].map((x) =>
        socket(x, key.width, [
          [-1, key.low - fit],
          [pocket, key.low - fit],
          [pocket, key.high + 2 * fit],
          [1.5, key.high + 2 * fit],
          // The latches hold the key against this face. It prints as a bridge,
          // so it is three lines wide.
          [1.2, key.high + joint.seat],
          [-1, key.high + joint.seat],
        ]),
      ),
      socket(0, latch.width, [
        [-1, lip - 0.3],
        [0, lip - 0.3],
        [0.3, lip],
        [back, lip],
        [back + lip - floor, floor],
        [pocket, floor],
        [pocket, barb[0][2] + release + 2 * fit],
        [-1, barb[0][2] + release + 2 * fit],
      ]),
    ]);
    return block(r, joint.rimHeight + 1, plate - 1)
      .subtract(block(r - joint.rimWidth, joint.rimHeight + 4, plate - 2))
      .subtract(
        union([0, 90, 180, 270].map((turn) => sockets.rotate([0, 0, turn]))),
      );
  }
  const slab = block(outer, plate, 0);
  const slots = [-mountSpacing / 2, mountSpacing / 2].map((x) =>
    union([
      rod(mount.slot / 2, plate + 2, x, 0, -1),
      rod(mount.entry / 2, plate + 2, x, -mount.travel, -1),
      box(mount.slot, mount.travel, plate + 2, [
        x - mount.slot / 2,
        -mount.travel,
        -1,
      ]),
    ]),
  );
  // The path of a screw head, widened by `wall`, over each slot.
  const caps = (wall: number, height: number, z: number) =>
    union(
      [-mountSpacing / 2, mountSpacing / 2].map((x) => {
        const r = mount.entry / 2 + wall;
        return union([
          rod(r, height, x, 0, z),
          rod(r, height, x, -mount.travel, z),
          box(2 * r, mount.travel, height, [x - r, -mount.travel, z]),
        ]);
      }),
    );
  // Wires drop through a hole in either bottom corner of the rings and leave
  // sideways through a groove in the back of the wall plate.
  const w = ledSpec.channelWidth,
    groove = ledSpec.channelDepth;
  const top = plate + joint.rimHeight + 1;
  const near = wire.radius - wire.hole / 2,
    far = wire.radius + wire.hole / 2;
  const corners = (profile: [number, number][]) =>
    union(
      [-45, -135].map((turn) =>
        extrude([profile], w)
          .rotate([90, 0, 0])
          .translate([0, w / 2, 0])
          .rotate([0, 0, turn]),
      ),
    );
  const wall = slab
    .add(rim())
    .add(caps(mount.cap.wall, mount.cap.room + mount.cap.wall + 1, plate - 1))
    .subtract(caps(0, mount.cap.room, plate))
    .subtract(union(slots))
    .subtract(
      corners([
        [near, -1],
        [far, -1],
        [far, top],
        [near, top],
      ]),
    )
    .subtract(
      box(2 * outer + 2, wire.exit, groove + 1, [
        -outer - 1,
        -wire.radius * Math.SQRT1_2 - wire.exit / 2,
        -1,
      ]),
    );
  // The post holds the light center in the emitter plane.
  const post = lid(0) - stackDepth;
  const solidFace = slab.add(rim());
  const cover = solidFace
    .add(rod(4, post + 1, 0, 0, plate - 1))
    .subtract(rod(2.5, post + 1, 0, 0, plate))
    .subtract(
      corners([
        [-w, plate - groove],
        [near, plate - groove],
        [far, plate], // this ramp turns the wires up into the hole
        [far, top],
        [near, top],
        [near, plate],
        [-w, plate],
      ]),
    );
  // Behind a picture the face is thinner. The wires run freely from the post to
  // the opening in the ring, so they do not cover the picture.
  const { face, wires } = front;
  const inner = R - joint.clearance - joint.rimWidth;
  const openCover = solidFace
    .subtract(block(inner, plate, face))
    .add(rod(4, plate + post - face + 0.5, 0, 0, face - 0.5))
    .subtract(rod(2.5, plate + post, 0, 0, wires[0]))
    .subtract(
      corners([
        [0, wires[0]],
        [near, wires[0]],
        [far, wires[0] + groove],
        [far, top],
        [near, top],
        [near, wires[1]],
        [0, wires[1]],
      ]),
    );
  return { wasm, wall, cover, openCover };
}
export function readMesh(solid: Manifold) {
  if (solid.status() !== "NoError" || solid.genus() < 0)
    throw Error("Invalid frame part");
  const mesh = solid.getMesh();
  return {
    position: Array.from(mesh.vertProperties, (v) => +v.toFixed(4) || 0),
    index: Array.from(mesh.triVerts),
  };
}
export async function buildFrame() {
  const { wall, cover } = await frameSolids();
  return [wall, cover].map(readMesh);
}

if (import.meta.main) {
  const names = ["wallPlate", "frontCover"];
  const parts = await buildFrame();
  await writeFile(
    new URL("../src/editor/frame.ts", import.meta.url),
    "// Generated by scripts/frame.ts. Do not edit.\n" +
      names
        .map(
          (name, i) => `export const ${name} = ${JSON.stringify(parts[i])};\n`,
        )
        .join(""),
  );
}
