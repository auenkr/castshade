// Builds the parts that do not depend on the shadow: the wall plate, the front
// cover and the LED arm. scripts/front.mjs cuts a picture into the open cover.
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
import { arm, ledSpec, stackDepth, wire } from "../src/editor/led.ts";
import { mount } from "../src/editor/wallPlate.ts";

// The arm is stored for this LED distance. The app changes the length of its leg.
const armHeight = 90;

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
  // The LED arm is drawn along the x axis, y across it and z up from the wall.
  const bar = (
    x: [number, number],
    y: [number, number],
    z: [number, number],
  ): Manifold => box(x[1] - x[0], y[1] - y[0], z[1] - z[0], [x[0], y[0], z[0]]);
  // A profile in x and z, `width` wide across the arm.
  const across = (profile: [number, number][], width: number) =>
    extrude([profile], width)
      .rotate([90, 0, 0])
      .translate([0, width / 2, 0]);
  const everyCorner = (m: Manifold) =>
    union([45, 135, 225, 315].map((turn) => m.rotate([0, 0, turn])));
  const { latch: snap, socket: cup, tab, ring, groove } = arm;
  const top = plate + joint.rimHeight;
  // The barb slides under a sloped lip. The strip stays slightly bent there,
  // which pulls the foot down and out against its socket.
  const face = arm.near - arm.fit;
  const barb = [0.5, 1.6, 2.2, 2.2 + snap.barb].map((z) => plate + z);
  const lip = barb[3] - snap.bend - arm.fit;
  const reach = snap.barb + 0.4; // depth of the room for the barb
  const w = arm.width / 2 + arm.fit;
  const end = arm.foot + arm.seat;
  const cups = everyCorner(
    bar(
      [face - cup.inner, end - 1],
      [-w - cup.wall, w + cup.wall],
      [plate - 1, top],
    ),
  );
  const sockets = everyCorner(
    union([
      bar([face, end], [-w, w], [plate, top + 1]),
      across(
        [
          [face + 0.1, plate],
          [face + 0.1, lip + 0.1],
          [face, lip],
          [face - reach, lip - reach],
          [face - reach, plate],
        ],
        2 * w,
      ),
      // A wider mouth guides the barb in.
      across(
        [
          [face + 0.1, top - 1.1],
          [face + 0.1, top + 1],
          [face - 1, top + 1],
          [face - 1, top],
          [face, top - 1],
        ],
        2 * w,
      ),
      // The wires drop through the plate below the groove in the foot.
      bar(
        [wire.radius - wire.hole / 2, wire.radius + wire.hole / 2],
        [-w, groove.depth - arm.width / 2 + 0.3],
        [-1, plate + 1],
      ),
    ]),
  );
  const wall = slab
    .add(rim())
    .add(cups)
    .add(caps(mount.cap.wall, mount.cap.room + mount.cap.wall + 1, plate - 1))
    .subtract(caps(0, mount.cap.room, plate))
    .subtract(union(slots))
    .subtract(sockets)
    .subtract(
      union(
        [-1, 1].map((side) =>
          box(2 * outer + 2, wire.exit, ledSpec.channelDepth + 1, [
            -outer - 1,
            side * wire.radius * Math.SQRT1_2 - wire.exit / 2,
            -1,
          ]),
        ),
      ),
    );
  // This ring takes the tab behind the LED. It ends just short of the arm, so
  // the arm cannot lift out of its socket while the cover is on.
  const back = stackDepth + arm.depth; // of the arm, from the light center
  const reachIn = lid(0) - back - tab.clear;
  const solidFace = slab.add(rim());
  const centered = (cover: Manifold, inside: number) =>
    cover
      .add(rod(ring.outer, plate + reachIn - inside + 0.5, 0, 0, inside - 0.5))
      .subtract(rod(ring.inner, plate + reachIn, 0, 0, inside));
  const cover = centered(solidFace, plate);
  // Behind a picture the face is thinner.
  const inner = R - joint.clearance - joint.rimWidth;
  const openCover = centered(
    solidFace.subtract(block(inner, plate, front.face)),
    front.face,
  );
  const h = armHeight,
    half = arm.width / 2,
    seat = h + stackDepth;
  const side: [number, number] = [-half, half];
  const strip = arm.near + snap.thick;
  const ledArm = union([
    bar([arm.near, arm.far], side, [plate, h + back]),
    bar([arm.near, arm.foot], side, [plate, top - 0.5]),
    bar([0, arm.far], side, [seat, h + back]),
    // The board rests on this pad. Their round edges line up.
    rod(ledSpec.boardRadius, arm.depth, 0, 0, seat).intersect(
      bar([-9, 9], [-half, 9], [0, 2 * h]),
    ),
    bar([-tab.half, tab.half], side, [h + back - 1, h + back + tab.length]),
    across(
      [
        [arm.near + 0.5, barb[0]],
        [arm.near + 0.5, barb[3]],
        [arm.near, barb[3]],
        [arm.near - snap.barb, barb[2]],
        [arm.near - snap.barb, barb[1]],
        [arm.near, barb[0]],
      ],
      arm.width,
    ),
  ])
    .subtract(
      bar([strip, strip + snap.slit], [-9, 9], [0, plate + snap.length]),
    )
    .subtract(rod(2.5, arm.bore + 1, 0, 0, seat - 1))
    .subtract(
      union([
        bar(
          [0, groove.at + groove.width / 2],
          [-9, groove.depth - half],
          [
            seat + groove.behind - groove.width / 2,
            seat + groove.behind + groove.width / 2,
          ],
        ),
        bar(
          [groove.at - groove.width / 2, groove.at + groove.width / 2],
          [-9, groove.depth - half],
          [0, seat + groove.behind],
        ),
      ]),
    )
    // Lay it flat for printing.
    .rotate([90, 0, 0])
    .translate([0, 0, half]);
  return { wasm, wall, cover, openCover, ledArm };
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
  const { wall, cover, ledArm } = await frameSolids();
  return [wall, cover, ledArm].map(readMesh);
}

if (import.meta.main) {
  const names = ["wallPlate", "frontCover", "armAt90"];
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
