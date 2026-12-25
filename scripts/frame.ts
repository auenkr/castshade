// Builds the wall plate, the plain front cover and the covers with a glowing
// picture. Each picture is an SVG in public/front, 106 mm wide, whose filled
// areas glow.
// Run `pnpm frame` after changing a joint dimension.
import Module from "manifold-3d";
import { readdir, readFile, writeFile } from "node:fs/promises";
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

const folder = new URL("../public/front/", import.meta.url);
// Outlines as seen from the room, in part coordinates.
export async function readPicture(name: string) {
  const svg = await readFile(new URL(name + ".svg", folder), "utf8");
  return svg
    .match(/ d="([^"]+)"/)![1]
    .split("Z")
    .filter(Boolean)
    .map((loop) =>
      loop
        .slice(1)
        .split("L")
        .map((p) => p.split(" ").map((v) => -v) as [number, number]),
    );
}

export async function buildFrame(pictures: string[] = []) {
  const wasm = await Module();
  wasm.setup();
  const { cube, cylinder, extrude, union } = wasm.Manifold;
  const { CrossSection } = wasm;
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
  const covers = await Promise.all(
    pictures.map(async (name) => {
      const { skin, black, half, wires } = front;
      const face = skin + black;
      const windows = new CrossSection(await readPicture(name));
      return solidFace
        .subtract(block(half, plate + 1, face))
        .subtract(windows.extrude(face + 1).translate([0, 0, skin]))
        .add(rod(4, plate + post - face / 2, 0, 0, face / 2))
        .subtract(rod(2.5, post + 1, 0, 0, plate))
        .subtract(
          corners([
            [-w, plate],
            [half, plate],
            [half, plate + wires],
            [-w, plate + wires],
          ]),
        )
        .subtract(
          corners([
            [half * Math.SQRT2 - 2, plate - groove],
            [near, plate - groove],
            [far, plate],
            [far, top],
            [near, top],
            [near, plate],
            [half * Math.SQRT2 - 2, plate],
          ]),
        );
    }),
  );
  return [wall, cover, ...covers].map((solid) => {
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
  const pictures = (await readdir(folder)).map((f) => f.replace(".svg", ""));
  const [wallPlate, frontCover, ...covers] = await buildFrame(pictures);
  const out = new URL("../src/editor/", import.meta.url);
  const note = "// Generated by scripts/frame.ts. Do not edit.\n";
  await writeFile(
    new URL("frame.ts", out),
    `${note}export const wallPlate = ${JSON.stringify(wallPlate)};
export const frontCover = ${JSON.stringify(frontCover)};
`,
  );
  for (const [i, name] of pictures.entries())
    await writeFile(
      new URL(`fronts/${name}.ts`, out),
      `${note}// prettier-ignore
export const cover = ${JSON.stringify(covers[i])};
`,
    );
}
