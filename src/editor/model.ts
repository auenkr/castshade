import { armAt90, frontCover, wallPlate } from "./frame.ts";
import type { Cover } from "./front.ts";
import { mount, mountingTemplate } from "./wallPlate.ts";
import {
  arm,
  cornerWay,
  ledFor,
  ledSpec,
  stackDepth,
  wire,
  type Corner,
} from "./led.ts";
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
export const partNames = ["Wall plate", "Front cover", ...names, "LED arm"];
// The stored arm fits an LED 90 mm from the wall. Every other distance only
// needs a longer or shorter leg, so move all that lies past the middle of it.
function ledArm(height: number) {
  return {
    index: armAt90.index,
    position: armAt90.position.map((v, i) =>
      i % 3 === 1 && v < -40 ? v + 90 - height : v,
    ),
  };
}
export function parts(d: Design) {
  return [
    wallPlate,
    frontCover,
    ...d.panels.map((p) => {
      const { points, faces } = panelMesh(p, d.height);
      return { position: points, index: faces };
    }),
    ledArm(d.height),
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
      color: { 0: 0x757980, 1: 0xddd9d1, 6: 0xd9975b }[i] ?? 0xb2b4b8,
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
  color: string,
  picture = false,
) {
  const led = ledFor(color);
  const shade = led.name.toLowerCase();
  const only = (text: string) => (picture ? text : "");
  return numbered(`Wall-mounted shadow box • ${boxDimensions(height)}. Approximate illuminated diameter ${diameter / 10} cm. LED center ${height} mm from the wall.

## What you need

- Seven printed parts (wall plate, LED arm, front cover and four sides).
- 3D printer, 0.4 mm nozzle and matte black filament. Lighter colors let stray light into the shadow. PETG flexes better than PLA for the latches.
${
  led.part
    ? `- One ${led.part} LED (${shade}).
- Separate round PCB, Ø10 × 1 mm, black if possible. Use the manufacturer’s footprint (two 0.8 × 0.8 mm pads with a 0.85 mm gap)${led.clear ? ", moved 0.25 mm so that the chip in the lens is centered" : ""}. Rear contacts in the middle 5 mm, where the arm has a hole for them.`
    : `- One ${shade} 0603 SMD LED${led.sold ? `, often sold as ${led.sold}` : ""}. It must be 1.6 × 0.8 mm and about 0.75 mm high, with a flat lens, a beam of 120° or more and a rating of 20 mA. No specific part has been checked for this color.
- Separate round PCB, Ø10 × 1 mm, black if possible. Use the footprint from the LED’s datasheet. Rear contacts in the middle 5 mm, where the arm has a hole for them.`
}
- Two thin insulated wires, red and black, no more than 0.5 mm thick with their insulation (30 AWG wire-wrap wire). About 20 cm of each runs inside the box, and the rest must reach the driver. 0.2 mm enamelled wire fits too.
- External regulated 20 mA constant-current LED driver rated for the LED’s forward drop (${led.volts ? `${led.volts[0]} V typical, ${led.volts[1]} V maximum at 20 mA` : "see its datasheet"}).
- Soldering tools, solder, glue, tape, straight edge, thin paper for shims and sandpaper.
- Wall template.svg, ruler, drill and thin flat screwdriver.
- Two pan-head screws with 3.5–4 mm shanks and 7–8.5 mm heads no more than 3.5 mm high, plus anchors suited to the wall and load.

## Print and check the fit

The wall plate ${picture ? "fits" : "and front cover fit"} every design. The LED arm and the sides fit only designs with the same ${height} mm LED distance.

1. Load parts as supplied in mm, rims up and side pegs up. The LED arm lies flat.${only(" The front cover prints with its picture face down.")}
2. Set variable line width, 0.08 mm layers and solid fill.
3. Check thin features and sloped cuts in the slicer.
${only("4. Print everything in black. No other filament is needed.\n")}4. Print the wall plate, the LED arm and one side.
5. Clear any stringing from the two slits at each end of the side.
6. Remove sagging strands from the socket roofs in the wall plate. Each side’s four rectangular keys bear the load against these roofs, setting the LED distance.
7. Look through the round holes in the back of the wall plate and clear sagging strands from the roofs of the two screw caps.
8. Press one end straight into the wall plate until it clicks. Each end has a springy latch.
8. Release it again with a thin flat screwdriver in the narrow gap at the very edge of the side, beside the wall plate. Take a side off, at the end of this guide, explains the twist.
9. Clear any stringing from the slit in the foot of the arm. Push the foot straight into any corner socket of the wall plate until it clicks. Pull it out again.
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

1. Place the LED on the PCB with its long axis running left to right. ${led.clear ? "Center the small chip that you see in the clear lens. It sits 0.25 mm off the middle of the LED." : "Center it."}
2. Solder the LED to the pads.
3. Strip 2 mm at both ends of each wire. On enamelled wire, scrape the enamel off.
4. Tin the bare ends.
5. Solder the red wire to the positive rear contact (anode) and the black wire to the negative one (cathode).

## Fit the LED to the arm

1. Lead both wires out of the hole in the round pad, through its open side.
2. Press them side by side into the groove, along the arm and down its leg to the foot. Let the rest hang free.
3. Hold them in the groove with small drops of glue. Keep glue off the foot.
4. Glue only the PCB to the round pad, with the lens facing the same way as the foot. Line up the round edges, because the LED must sit in the middle. Its long axis runs level once the arm stands in its corner, so turn it 45° to the arm. Keep glue off the lens.
5. Lay the arm flat before the glue sets. Measure along the leg from the end of the foot to the front of the lens. It should be ${(height - plate - ledSpec.lightCenter).toFixed(2)} mm. Up to 0.15 mm less is fine.
6. Add a thin paper shim under the board if the lens sits too far from the foot, or sand the pad if it sits too close.

Note: This distance affects the size and sharpness of the shadow. 1 mm too much makes a 75 cm shadow about 3–4 cm smaller.

## Test the light

1. Connect the wires to the switched-off driver, matching polarity.
2. Switch on the driver. The LED should light up ${shade}.
3. Switch off the driver.
4. Disconnect the wires from the driver.

Note: The wall takes the color of the fitted LED. This guide is for ${shade}. For another color, choose it in the app and download the files again. The printed parts stay the same.

## Fit the arm

The power comes in at the wall end. From there the wires run through the ${corner.split(" ")[0]} groove behind the wall plate, through the small hole in the ${corner} socket, up the groove in the leg and along the arm to the LED.

Facing the wall, use the ${corner} corner. The picture is darkest there, which hides the shadow of the leg best. The arm fits all four corners, so check this again when you print sides with another picture.

1. Hold the wall plate as it will hang, with its inside facing you. The round ends of the two screw slots point down.
2. Feed both wires through the small hole in the ${corner} socket.
3. Push the foot of the arm straight in until it clicks and sits flat on the plate.
4. Pull the slack gently from behind the plate.

## Join the sides

The box snaps together without screws or glue.

1. Hold the front cover over the arm. The tab behind the LED drops into the ring in the middle of the cover, which centers the LED.
2. Find each side’s number. It is the number of dots on the inside.
3. As you face the wall, the places are ${names.map((name, i) => `${name}: side ${i + 1}`).join(", ")}.
4. Point the dotted ends toward the front cover.
5. Line up the first side’s pegs with the sockets in the wall plate and front cover.
6. Press each end straight in until it clicks.
7. Fit the other three sides the same way.
8. Secure the wires behind the plate with a small piece of tape.

## Hang the box

1. Lay the wires in the ${corner.split(" ")[0]} groove across the back of the wall plate.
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

## Change the arm or the LED

The front cover holds no wires, and the arm is not glued.

1. Switch off the power, lift the box off the wall and disconnect the wires from the driver.
2. Free the front cover from all four sides, as above, and lift it off.
3. Pull the arm straight out of its socket. A firm pull releases the click.
4. Push in another arm, for example one with an LED of another color.
`);
}
export function archive(items: ReturnType<typeof parts>, instructions: string) {
  const files: Record<string, Uint8Array> = {
    "Assembly.txt": strToU8(instructions),
    "Wall template.svg": strToU8(mountingTemplate()),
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
) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(archive(items, instructions))], {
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
  corner: Corner,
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
    if (i === 6) {
      const frame = armFrame(corner);
      obj.setRotationFromMatrix(frame);
      obj.position.setFromMatrixColumn(frame, 2).multiplyScalar(-arm.width / 2);
      obj.position.z = split ? armLift : 0;
    } else if (i >= 2) {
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

const armLift = 150;
const wireTail = 7; // stays inside the dark band around the box
// The arm prints with its length along x and its leg along -y.
function armFrame(corner: Corner) {
  const [x, y] = cornerWay(corner).map((v) => v * Math.SQRT1_2);
  return new T.Matrix4().makeBasis(
    new T.Vector3(x, y, 0),
    new T.Vector3(0, 0, -1),
    new T.Vector3(-y, x, 0),
  );
}
// The two wires as straight runs: out of the pad, along the arm, down its leg
// and out sideways behind the wall plate. They are not printed. They stay inside
// the outline of the arm, so they cast no shadow of their own.
// For the 3D view, `lift` raises the arm off the wall plate and `tail` lets the
// wires stick out beside the box.
export function wires(height: number, corner: Corner, lift = 0, tail = 0) {
  const [sx, sy] = cornerWay(corner);
  const { groove } = arm;
  const inside = (groove.depth - arm.width) / 2,
    seat = height + stackDepth + lift,
    back = ledSpec.channelDepth / 2;
  // From [along the arm, across it, up from the wall].
  const at = (u: number, w: number, z: number) =>
    new T.Vector3(
      (sx * u - sy * w) * Math.SQRT1_2,
      (sy * u + sx * w) * Math.SQRT1_2,
      z,
    );
  return [-1, 1].flatMap((sign) => {
    const material = new T.MeshStandardMaterial({
      color: sign < 0 ? 0xe0352b : 0x17181a,
    });
    const aside = (sign * wire.apart) / 2;
    const run = seat + groove.behind + aside,
      out = at(groove.at + aside, inside, back);
    const path = [
      at(aside, inside, seat),
      at(aside, inside, run),
      at(groove.at + aside, inside, run),
      out,
      new T.Vector3(sx * (outer + tail), out.y, back),
    ];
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

// Purchased components are for inspection only. Keep them out of the STL.
export function ledAssembly(
  height: number,
  color: string,
  corner: Corner,
  split = false,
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
    "LED",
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
    new T.MeshStandardMaterial({ color: 0x1f1f21 }),
    0,
    0,
    front + spec.depth + spec.boardDepth / 2,
  ).rotation.x = Math.PI / 2;
  // The group moves up with the arm, but the wires start at the wall plate.
  const lift = split ? armLift : 0;
  wires(height, corner, lift, wireTail).forEach((obj) => {
    obj.position.z -= lift;
    group.add(obj);
  });
  return group;
}

// The side the model was turned to. Every change on screen builds the view
// again, and it must not turn back each time.
export type Turn = { split: boolean; from: T.Vector3 };
export function render(
  el: HTMLDivElement,
  items: ReturnType<typeof parts>,
  height: number,
  zoom: number,
  split: boolean,
  cutaway: boolean,
  ledColor: string,
  corner: Corner,
  turn: { current?: Turn },
) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  el.append(r.domElement);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 1, 2000);
  const center = new T.Vector3(split ? 52 : 0, 0, height / 2);
  const from =
    turn.current?.split === split
      ? turn.current.from
      : split
        ? new T.Vector3(330, 250, 500)
        : new T.Vector3(235, 152, 236);
  camera.position.copy(from).add(center);
  const controls = new OrbitControls(camera, r.domElement);
  controls.target.copy(center);
  controls.update();
  controls.enableZoom = false;
  controls.enablePan = false;
  const light = new T.DirectionalLight(0xfff3da, 2.3);
  light.position.set(4, 9, 6);
  scene.add(light, new T.HemisphereLight(0xffffff, 0x807870, 1.65));
  const built = assembly(items, height, split, corner);
  scene.add(...built.filter((_, i) => !cutaway || i < 2 || i > 3));
  const electronics = ledAssembly(height, ledColor, corner, split);
  electronics.position.z = split ? armLift : 0;
  scene.add(electronics);
  const glow = new T.SpotLight(ledColor, 4200, 0, Math.PI / 2, 0.6);
  glow.position.z = height + electronics.position.z - 0.05;
  scene.add(glow, glow.target);
  const draw = () => r.render(scene, camera);
  controls.addEventListener("change", () => {
    turn.current = { split, from: camera.position.clone().sub(center) };
    draw();
  });
  const steer = (e: KeyboardEvent) => {
    const [across, up] =
      {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[e.key] ?? [];
    if (across === undefined || up === undefined) return;
    e.preventDefault();
    const at = new T.Spherical().setFromVector3(
      camera.position.clone().sub(center),
    );
    at.theta += across * 0.15;
    at.phi += up * 0.15;
    camera.position.setFromSpherical(at.makeSafe()).add(center);
    controls.update();
  };
  el.addEventListener("keydown", steer);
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
    el.removeEventListener("keydown", steer);
    controls.dispose();
    for (const obj of electronics.children)
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
    r.dispose();
    r.domElement.remove();
  };
}
