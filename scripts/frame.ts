// Builds the parts that do not depend on the shadow: the wall plate, the plain
// front cover, and the cover and LED post that go with a front picture.
// Run `pnpm frame` after changing a joint dimension.
import Module from "manifold-3d";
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

export async function buildFrame() {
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
  // The picture panel drops in from behind onto a lip and clicks under ridges.
  const { ridge, pin, wires } = front;
  const inner = R - joint.clearance - joint.rimWidth;
  const low = front.back + ridge.gap;
  const ridges = [0, 180].flatMap((turn) =>
    [-ridge.x, ridge.x].map((x) =>
      extrude(
        [
          [
            [-0.5, low],
            [ridge.depth, low],
            [ridge.depth, low + 0.3],
            [0, low + 0.3 + ridge.depth],
            [-0.5, low + 0.3 + ridge.depth],
          ],
        ],
        ridge.width,
      )
        .rotate([90, 0, -90])
        .translate([x + ridge.width / 2, inner, 0])
        .rotate([0, 0, turn]),
    ),
  );
  const pictureCover = solidFace
    .subtract(block(front.opening, plate + 2, -1))
    .subtract(block(inner, plate, front.lip))
    .add(union(ridges))
    .subtract(
      corners([
        [inner * Math.SQRT2 - 2, front.back + wires[0]],
        [near, front.back + wires[0]],
        [far, front.back + wires[0] + groove],
        [far, top],
        [near, top],
        [near, front.back + wires[1]],
        [inner * Math.SQRT2 - 2, front.back + wires[1]],
      ]),
    );
  // It prints with the seat of the LED board down. Slots on all four diagonals
  // let the pin go in any way round.
  const length = plate + post - front.back;
  const slot = wires[1] - wires[0];
  const postPart = rod(4, length, 0, 0, 0)
    .add(block(pin.half, pin.length + 1, length - 1))
    .subtract(rod(2.5, length - wires[0] + 1, 0, 0, -1))
    .subtract(
      union(
        [45, 135].map((turn) =>
          box(12, w, slot, [-6, -w / 2, length - wires[1]]).rotate([
            0,
            0,
            turn,
          ]),
        ),
      ),
    );
  return [wall, cover, pictureCover, postPart].map((solid) => {
    if (solid.status() !== "NoError" || solid.genus() < 0)
      throw Error("Invalid frame part");
    const mesh = solid.getMesh();
    return {
      position: Array.from(mesh.vertProperties, (v) => +v.toFixed(4) || 0),
      index: Array.from(mesh.triVerts),
    };
  });
}

if (import.meta.main) {
  const names = ["wallPlate", "frontCover", "pictureCover", "ledPost"];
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
