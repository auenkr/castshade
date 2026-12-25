import { frontCover, wallPlate } from "./frame.ts";
import type { Cover } from "./front.ts";
import { mount, mountingTemplate, paperTemplate } from "./wallPlate.ts";
import { tint } from "./projection.ts";
import { ledSpec, stackDepth, wire, type Corner } from "./led.ts";
import * as T from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { zipSync, strToU8 } from "fflate";
import {
  axes,
  mountSpacing,
  lid,
  names,
  outer,
  panelMesh,
  plate,
  front,
  type Design,
  joint,
} from "./geometry.ts";

export function validateMesh(g: T.BufferGeometry) {
  const pos = g.getAttribute("position"),
    idx = g.index!;
  if (!idx || !pos || !idx.count || idx.count % 3)
    throw Error("Missing triangles");
  const edges = new Set<number>();
  const parent = Uint32Array.from({ length: pos.count }, (_, i) => i);
  function find(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    cross = new T.Vector3();
  let volume = 0;
  for (let i = 0; i < idx.count; i += 3) {
    const x = idx.getX(i),
      y = idx.getX(i + 1),
      z = idx.getX(i + 2);
    if (Math.max(x, y, z) >= pos.count) throw Error("Invalid vertex index");
    parent[find(y)] = parent[find(x)] = find(z);
    a.fromBufferAttribute(pos, x);
    b.fromBufferAttribute(pos, y);
    c.fromBufferAttribute(pos, z);
    volume += a.dot(cross.crossVectors(b, c));
    if (cross.crossVectors(b.sub(a), c.sub(a)).lengthSq() < 1e-12)
      throw Error("Degenerate face");
    for (const [u, v] of [
      [x, y],
      [y, z],
      [z, x],
    ]) {
      const key = u * pos.count + v;
      if (edges.has(key)) throw Error("Duplicate edge");
      edges.add(key);
    }
  }
  if (parent.some((_, i) => find(i) !== find(0)))
    throw Error("Disconnected mesh");
  if (!Number.isFinite(volume) || !(volume > 0)) throw Error("Invalid volume");
  for (const key of edges)
    if (!edges.has((key % pos.count) * pos.count + Math.floor(key / pos.count)))
      throw Error("Unclosed surface");
}
export const partNames = ["Wall plate", "Front cover", ...names];
export function parts(d: Design) {
  return [
    wallPlate,
    frontCover,
    ...d.panels.map((p) => {
      const { points, faces } = panelMesh(p, d.height);
      return { position: points, index: faces };
    }),
  ].map((part, i) => solid(part, i));
}
function solid(
  { position, index }: { position: number[]; index: number[] },
  i: number,
) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  validateMesh(g);
  return makeMesh(g, i);
}
// A front picture only swaps the cover. Its openings sit behind the LED, so the
// shadow does not change.
export function withPicture(items: ReturnType<typeof parts>, cover: Cover) {
  const face = solid(cover, 1);
  face.material.color.set(0x39373a); // as dark as it prints, so the glow shows
  return [items[0], face, ...items.slice(2)];
}
function makeMesh(g: T.BufferGeometry, i: number) {
  const obj = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      color: [0x757980, 0xddd9d1][i] ?? 0xb2b4b8,
      flatShading: true,
    }),
  );
  obj.name = partNames[i];
  return obj;
}
export type PackedMesh = {
  position: Float32Array;
  index: Uint16Array | Uint32Array;
};
export function unpack(items: PackedMesh[]) {
  return items.map(({ position, index }, i) => {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(position, 3));
    g.setIndex(new T.BufferAttribute(index, 1));
    return makeMesh(g, i);
  });
}
export function boxDimensions(height: number) {
  return `${2 * outer} × ${2 * outer} × ${(lid(height) + plate).toFixed(1)} mm`;
}

// Count the steps of each section, so optional steps need no second numbering.
function numbered(text: string) {
  let step = 0;
  return text.replace(/^(## |\d+\. )/gm, (mark) =>
    mark === "## " ? ((step = 0), mark) : `${++step}. `,
  );
}
// AssemblyGuide.tsx explains the markup. The same text is saved as Assembly.txt.
export function guide(
  height: number,
  diameter: number,
  corner: Corner,
  picture = false,
) {
  const hand = corner === "left" ? "right" : "left";
  const only = (text: string) => (picture ? text : "");
  return numbered(`Wall-mounted shadow box • ${boxDimensions(height)}. Approximate illuminated diameter ${diameter / 10} cm. LED center ${height} mm from the wall.

## What you need

- Six printed parts (wall plate, front cover and four sides).
- 3D printer, 0.4 mm nozzle and matte black filament. Lighter colors let stray light into the shadow. PETG flexes better than PLA for the latches.
${only(`- White card, about 0.3 mm thick (200–300 g/m²), at least ${2 * front.card.half} mm square.\n- Tracing paper, at least ${2 * front.sheet.half} mm square.\n`)}- One ${ledSpec.part} white LED.
- Separate Ø10 × 1 mm round PCB. Use the manufacturer’s footprint (two 0.8 × 0.8 mm pads with a 0.85 mm gap). Rear contacts inside the Ø5 mm bore.
- Two enamelled copper wires, each 0.2 mm thick (SWG 36 or AWG 32).
- External regulated 20 mA constant-current LED driver rated for the LED’s forward drop (3.3 V typical, 4 V maximum at 20 mA).
- Soldering tools, solder, glue, tape, straight edge, thin paper for shims and sandpaper.
- Wall template.svg, ruler, drill and thin flat screwdriver.
- Two pan-head screws with 3.5–4 mm shanks and 7–8.5 mm heads, plus anchors suited to the wall and load.

## Print and check the fit

The wall plate ${picture ? "fits" : "and front cover fit"} every design. Sides fit only designs with the same ${height} mm LED distance.

1. Load parts as supplied in mm, rims up and side pegs up.${only(" The front cover prints with its picture face down.")}
2. Set variable line width, 0.08 mm layers and solid fill.
3. Check thin features and sloped cuts in the slicer.
${only("4. Print everything in black. No other filament is needed.\n")}4. Print the wall plate and one side.
5. Clear any stringing from the two slits at each end of the side.
6. Remove sagging strands from the socket roofs in the wall plate. Each side’s four rectangular keys bear the load against these roofs, setting the LED distance.
7. Press one end straight into the wall plate until it clicks. Each end has a springy latch.
8. Release it again with a thin flat screwdriver in the narrow gap at the very edge of the side, beside the wall plate. Take a side off, at the end of this guide, explains the twist.
9. Print the front cover and remaining three sides.
10. Clear the side slits and front cover socket roofs as before.
${only("11. Clear any stringing from the openings of the picture.\n")}
## Put up the wall screws

1. Print Wall template.svg at 100%.
2. Check that the printed scale measures 20 mm.
3. Mark two level screw centers ${mountSpacing} mm apart.
4. Mark a hole anywhere behind the template’s groove marking to hide the wires completely (optional).
5. Check for hidden cables, pipes and other utilities before drilling.
6. Drill the marked holes.
7. Fit the anchors.
8. Install the screws with ${(plate + 0.2).toFixed(1)} mm under each head to start.

## Wire the LED

Warning: Never connect the LED directly to 5 V or mains. Observe polarity at the LED and driver.

1. Center the LED on the PCB with its long axis running left to right.
2. Solder the LED to the pads.
3. Scrape the enamel off both ends of each wire.
4. Tin the bare ends.
5. Solder the wires to the rear contacts.

${only(`## Fit the paper behind the picture

Black plastic blocks the light, and the openings let it out. The card sends the LED’s light back to the front, and the tracing paper spreads it evenly.

1. Print Paper template.svg at 100% and check its scale.
2. Cut the card and the tracing paper along the outlines.
3. Slide the hole of the tracing paper over the LED post and lay the sheet flat on the inside of the cover.
4. Fix its edges with a few small dabs of glue. Keep glue off the openings.
5. Lay the card on the ring of the wall plate, white side up. Leave the holes in its corners free.
6. Glue it to the ring at a few points.

`)}## Fit the LED

Facing the wall, use the bottom ${corner} corner for the wires. The picture is darkest there.

1. Turn the cover’s inside toward you with both bottom corner ${picture ? "openings" : "grooves"} pointing down. Left and right are reversed.
2. Feed both wires through the ${picture ? "" : `${(lid(height) - height - stackDepth).toFixed(2)} mm `}post.
${
  picture
    ? `3. Lead them out of the slot in the post on your ${hand}, and straight across to the opening in the ring there. The ramp turns them up through the corner hole.
4. Pull them straight, so they stay clear of the paper, and secure them in the opening with a drop of glue. A wire that lies on the paper shows as a line.`
    : `3. Press them into the groove on your ${hand} and under the rim. The ramp turns them up through the corner hole.
4. Secure the wires in the groove with a drop of glue.`
}
5. Provide strain relief for the wires.
6. Glue only the PCB to the post with the lens facing the wall. Keep glue off the lens.

## Check the lens height

Check before the glue sets. Lens height affects sharpness. A deep lens cuts off the outer shadow.

1. Lay a straight edge across the front cover rim.
2. Check that the lens front sits ${(joint.rimHeight - lid(0) - ledSpec.lightCenter).toFixed(2)} mm below it. Up to 0.15 mm closer is fine.
3. Add a thin paper shim under the board if the lens sits too deep.
4. Sand the end of the post if the lens sits too high.
5. Recheck the gap after any adjustment.

## Test the light

1. Connect the wires to the switched-off driver, matching polarity.
2. Switch on the driver. The LED should light up white.
3. Switch off the driver.
4. Disconnect the wires from the driver.

Note: The wall takes the color of the fitted LED. The app’s preview color doesn’t change it. A different LED can change brightness and sharpness.

## Join the sides

The box snaps together without screws or glue.

1. Find each side’s number. It is the number of dots on the inside.
2. As you face the wall, the places are ${names.map((name, i) => `${name}: side ${i + 1}`).join(", ")}.
3. Point the dotted ends toward the front cover.
4. Line up the first side’s pegs with the sockets in the wall plate and front cover.
5. Press each end straight in until it clicks.
6. Fit two more sides the same way.
7. Pass both wires through the hole in the bottom ${corner} corner of the wall plate.
8. Snap in the last side.
9. Pull the slack gently from behind the plate.
10. Check that the wires run straight, one behind the other as seen from the LED. The preview includes their thin line. Thick, loose or side-by-side wires cast a darker line.
11. Secure them behind the plate with a small piece of tape.

## Hang the box

1. Lay the wires in the groove across the back of the wall plate.
2. Lead them out sideways at either edge, flat against the wall, or through the hole you drilled behind the groove.
3. Leave enough slack to lift the box off the screws.
4. Fit the lower Ø${mount.entry} mm openings over the screw heads.
5. Slide the box down ${mount.travel} mm into the ${mount.slot} mm slots.
6. If the box is loose or will not slide down, lift it off, turn the screws a little and try again until it fits snugly.
7. Reconnect the wires to the switched-off driver, matching polarity.
8. Switch on the driver.

## Take a side off

1. Switch off the power.
2. Lift the box off the wall screws.
3. Find the narrow edge gap beside the front cover. Skip the second slit farther in.
4. Slide a thin flat screwdriver into the edge gap about 10 mm to one side of the middle.
5. Twist gently to push the springy strip away from the cover.
6. Lift that end of the side.
7. Repeat at the wall plate. The other sides stay in place.
`);
}
export function archive(
  items: ReturnType<typeof parts>,
  instructions: string,
  picture = false,
) {
  const files: Record<string, Uint8Array> = {
    "Assembly.txt": strToU8(instructions),
    "Wall template.svg": strToU8(mountingTemplate()),
    ...(picture && { "Paper template.svg": strToU8(paperTemplate()) }),
  };
  for (const item of items) {
    const data = new STLExporter().parse(item, { binary: true });
    files[item.name + ".stl"] = new Uint8Array(data.buffer);
  }
  return zipSync(files, { level: 4 });
}
export function download(
  items: ReturnType<typeof parts>,
  instructions: string,
  picture: boolean,
) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(archive(items, instructions, picture))], {
      type: "application/zip",
    }),
  );
  link.download = "Castshade.zip";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

export function assembly(
  items: ReturnType<typeof parts>,
  height: number,
  split: boolean,
) {
  const gap = split ? 22 : 0;
  return items.map((item, i) => {
    const obj = item.clone();
    if (i === 0) obj.position.z = -gap;
    if (i === 1) {
      obj.rotation.y = Math.PI;
      obj.position.z = lid(height) + plate + gap;
      obj.position.x = split ? 165 : 0;
    }
    if (i >= 2) {
      const [nx, ny] = axes[i - 2];
      obj.setRotationFromMatrix(
        new T.Matrix4().makeBasis(
          new T.Vector3(ny, -nx, 0),
          new T.Vector3(0, 0, 1),
          new T.Vector3(-nx, -ny, 0),
        ),
      );
      obj.position.set(nx * (outer + gap), ny * (outer + gap), plate);
    }
    obj.updateMatrixWorld();
    return obj;
  });
}

// The two wires as straight runs: out of the post, along the cover, down one
// corner and out sideways behind the wall plate. They are not printed, but the
// simulation includes them because the run between the rings crosses the light.
export function wires(height: number, corner: Corner, picture = false) {
  const side = corner === "left" ? -1 : 1;
  const material = new T.MeshStandardMaterial({ color: 0x9a5a34 });
  const run = picture
      ? lid(height) + plate - (front.wires[0] + front.wires[1]) / 2
      : lid(height) + 0.15,
    back = ledSpec.channelDepth / 2;
  return [-1, 1].flatMap((sign) => {
    const at = (wire.radius + (sign * wire.apart) / 2) * Math.SQRT1_2;
    const path = [
      [sign * 0.45, 0, height + stackDepth],
      [sign * 0.2 * Math.SQRT1_2, sign * side * 0.2 * Math.SQRT1_2, run],
      [side * at, -at, run],
      [side * at, -at, back],
      [side * outer, -at, back],
    ].map((p) => new T.Vector3(...p));
    return path.slice(1).map((to, i) => {
      const from = path[i];
      const way = to.clone().sub(from);
      const obj = new T.Mesh(
        new T.CylinderGeometry(
          wire.diameter / 2,
          wire.diameter / 2,
          way.length(),
          12,
        ),
        material,
      );
      obj.name = "Wire";
      obj.position.copy(from).add(to).divideScalar(2);
      obj.quaternion.setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        way.normalize(),
      );
      obj.updateMatrixWorld();
      return obj;
    });
  });
}

// The two sheets of paper that go with a front picture. The tracing paper shows
// the light that reaches it.
function papers(height: number, split: boolean, led: string) {
  const { card, sheet, face } = front;
  const c = card.half,
    k = c - card.corner,
    s = sheet.half;
  const white = new T.Shape(
    [
      [k, -c],
      [c, -k],
      [c, k],
      [k, c],
      [-k, c],
      [-c, k],
      [-c, -k],
      [-k, -c],
    ].map(([x, y]) => new T.Vector2(x, y)),
  );
  const thin = new T.Shape(
    [
      [-s, -s],
      [s, -s],
      [s, s],
      [-s, s],
    ].map(([x, y]) => new T.Vector2(x, y)),
  );
  thin.holes.push(new T.Path().absarc(0, 0, sheet.hole, 0, 2 * Math.PI, true));
  const base = new T.Mesh(
    new T.ExtrudeGeometry(white, {
      depth: card.thickness,
      bevelEnabled: false,
    }),
    new T.MeshStandardMaterial({ color: 0xffffff }),
  );
  base.position.z = plate + joint.rimHeight + (split ? 14 : 0);
  // Taken apart, no lamp shines on the paper.
  const glow = split ? undefined : new T.CanvasTexture(tint(led));
  const shape = new T.ShapeGeometry(thin, 48);
  if (glow) {
    glow.colorSpace = T.SRGBColorSpace;
    const { position, uv } = shape.attributes;
    for (let i = 0; i < position.count; i++)
      uv.setXY(
        i,
        position.getX(i) / (2 * front.half) + 0.5,
        position.getY(i) / (2 * front.half) + 0.5,
      );
  }
  const back = new T.Mesh(
    shape,
    glow
      ? new T.MeshBasicMaterial({ map: glow, side: T.DoubleSide })
      : new T.MeshBasicMaterial({ color: 0xd9d8d2, side: T.DoubleSide }),
  );
  back.position.set(
    split ? 165 : 0,
    0,
    lid(height) + plate - face - 0.05 + (split ? 8 : 0),
  );
  base.name = "White card";
  back.name = "Tracing paper";
  return { meshes: [base, back], glow };
}

// Purchased components are for inspection only. Keep them out of the STL.
export function ledAssembly(
  height: number,
  color: string,
  corner: Corner,
  split = false,
  picture = false,
) {
  const group = new T.Group();
  const spec = ledSpec;
  function add(
    name: string,
    shape: T.BufferGeometry,
    material: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(shape, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  const front = height - spec.lightCenter;
  const lensDepth = spec.depth - spec.base;
  add(
    spec.part,
    new T.BoxGeometry(spec.lensWidth, spec.height, lensDepth),
    new T.MeshBasicMaterial({ color }),
    0,
    0,
    front + lensDepth / 2,
  );
  add(
    "Substrate",
    new T.BoxGeometry(spec.width, spec.height, spec.base),
    new T.MeshStandardMaterial({ color: 0xe6dfcb }),
    0,
    0,
    front + spec.depth - spec.base / 2,
  );
  add(
    "Carrier",
    new T.CylinderGeometry(
      spec.boardRadius,
      spec.boardRadius,
      spec.boardDepth,
      64,
    ),
    new T.MeshStandardMaterial({ color: 0x286956 }),
    0,
    0,
    front + spec.depth + spec.boardDepth / 2,
  ).rotation.x = Math.PI / 2;
  if (split) return group;
  wires(height, corner, picture).forEach((obj) => group.add(obj));
  return group;
}

export function render(
  el: HTMLDivElement,
  items: ReturnType<typeof parts>,
  height: number,
  zoom: number,
  split: boolean,
  cutaway: boolean,
  ledColor: string,
  corner: Corner,
  picture = false,
) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  el.append(r.domElement);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 1, 2000);
  const center = new T.Vector3(split ? 52 : 0, 0, height / 2);
  camera.position
    .set(
      ...((split ? [330, 250, 500] : [235, 152, 236]) as [
        number,
        number,
        number,
      ]),
    )
    .add(center);
  const controls = new OrbitControls(camera, r.domElement);
  controls.target.copy(center);
  controls.update();
  controls.enableZoom = false;
  controls.enablePan = false;
  const light = new T.DirectionalLight(0xfff3da, 2.3);
  light.position.set(4, 9, 6);
  scene.add(light, new T.HemisphereLight(0xffffff, 0x807870, 1.65));
  const built = assembly(items, height, split);
  scene.add(...built.filter((_, i) => !cutaway || i < 2 || i > 3));
  const paper = picture ? papers(height, split, ledColor) : undefined;
  if (paper) scene.add(...paper.meshes);
  const electronics = ledAssembly(height, ledColor, corner, split, picture);
  electronics.position.set(split ? 165 : 0, 0, split ? 22 : 0);
  scene.add(electronics);
  const glow = new T.SpotLight(ledColor, 4200, 0, Math.PI / 2, 0.6);
  glow.position.set(
    electronics.position.x,
    0,
    height + electronics.position.z - 0.05,
  );
  glow.target.position.set(electronics.position.x, 0, 0);
  scene.add(glow, glow.target);
  const draw = () => r.render(scene, camera);
  controls.addEventListener("change", draw);
  const observer = new ResizeObserver(() => {
    const w = el.clientWidth,
      h = el.clientHeight;
    camera.aspect = w / h;
    camera.zoom = (zoom / 100) * Math.min(split ? 1.18 : 1, camera.aspect);
    camera.updateProjectionMatrix();
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.setSize(w, h);
    draw();
  });
  observer.observe(el);
  return () => {
    observer.disconnect();
    controls.dispose();
    for (const obj of [...electronics.children, ...(paper?.meshes ?? [])])
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
    paper?.glow?.dispose();
    r.dispose();
    r.domElement.remove();
  };
}
