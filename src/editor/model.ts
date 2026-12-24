import { frontCover, wallPlate } from "./frame.ts";
import { mount, mountingTemplate } from "./wallPlate.ts";
import { ledSpec, stackDepth } from "./led.ts";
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
export const partNames = ["Wall plate", "Front cover", ...names];
export function parts(d: Design) {
  return [
    wallPlate,
    frontCover,
    ...d.panels.map((p) => {
      const { points, faces } = panelMesh(p, d.height);
      return { position: points, index: faces };
    }),
  ].map(({ position, index }, i) => {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    validateMesh(g);
    return makeMesh(g, i);
  });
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

export function guide(height: number, diameter: number) {
  return `Wall-mounted shadow box • ${boxDimensions(height)}. Approximate illuminated diameter ${diameter / 10} cm. LED center ${height} mm from the wall.

1. Print six parts in mm as supplied (rims up, sides with the pegs up) using matte black filament. Lighter colors let stray light into the shadow. Use a 0.4 mm nozzle, variable line width, 0.08 mm layers and solid fill. Check thin features and sloped cuts in your slicer. The wall plate and front cover fit every design. The four sides fit any design with the same ${height} mm LED distance.

2. The box joins by shape alone, with no screws or glue. Each side has four rectangular keys that carry the load and a springy latch at each end. PETG flexes better than PLA for the latches. Clear any stringing from the two slits at each end of a side. Remove any sagging strands from the roofs of the sockets in the wall plate and front cover, because the keys press against them and set the LED distance. Then test one side in the wall plate before printing the rest.

3. Print Wall template.svg at 100% and verify its 20 mm scale. Use two level pan-head screws ${mountSpacing} mm apart with anchors appropriate to the wall and load. Check for hidden utilities before drilling. Use 3.5–4 mm shanks and 7–8.5 mm heads. Start with ${(plate + 0.2).toFixed(1)} mm under each head and adjust for a snug fit. Fit the lower Ø${mount.entry} mm openings over the heads and slide down ${mount.travel} mm into the ${mount.slot} mm slots.

4. Use one ${ledSpec.part} white LED on a separate Ø10 × 1 mm round PCB with rear contacts inside the Ø5 mm bore. Use the manufacturer footprint (two 0.8 × 0.8 mm pads with 0.85 mm gap). Center the LED horizontally, long axis left to right. Solder the LED and leads before mounting. Use an external regulated 20 mA constant-current LED driver with suitable voltage compliance (3.3 V typical, 4 V maximum forward drop at 20 mA). Observe polarity. Never connect directly to 5 V or mains.

Feed two fine insulated leads (each ≤0.6 mm OD) through the ${(lid(height) - height - stackDepth).toFixed(2)} mm post on the front cover, then along the 2 × 1.2 mm groove and under the rim to the top edge. Glue only the PCB to the post. The LED lens must face the wall. Its position decides how sharp and complete the outer shadow is, so check it before the glue sets: lay a straight edge across the rim of the front cover, and the front of the lens should sit ${(joint.rimHeight - lid(0) - ledSpec.lightCenter).toFixed(2)} mm below it. Up to 0.15 mm closer to the straight edge is fine. If it sits any deeper, add a thin paper shim under the board, because a deep LED cuts off the outer shadow. If it sits too high, sand the end of the post. Keep glue off the lens and provide strain relief.

5. Dots on the inside of each side give its number. Looking at the wall, fit ${names.map((name, i) => `${name}: side ${i + 1}`).join(", ")}. The end with the dots goes against the front cover. Line up the pegs with the sockets in the wall plate and front cover, then press each end straight in until it clicks. Fit all four sides before hanging the box.

6. To take a side off, switch off the power and lift the box off its wall screws first. Each end of a side has a narrow gap at its very edge, beside the front cover or wall plate, and a second slit a little further in. Slide a thin flat screwdriver into the edge gap, about 10 mm to one side of the middle. On the top side this also keeps the blade away from the wires. Twist gently to push the springy strip away from the cover and lift that end. Then do the same at the wall plate. The other sides stay in place. Sides made for a different LED distance do not fit.`;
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
) {
  const gap = split ? 22 : 0;
  return items.map((item, i) => {
    const obj = item.clone();
    if (i === 0) obj.position.z = -gap;
    if (i === 1) {
      obj.rotation.y = Math.PI;
      obj.position.z = lid(height) + plate + gap;
      obj.position.x = split ? 103 : 0;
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

// Purchased components are for inspection only. Keep them out of the STL.
export function ledAssembly(height: number, color: string) {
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
  for (const sign of [-1, 1]) {
    const x = sign * 0.45;
    const z = lid(height) + ledSpec.channelDepth / 2;
    const path = new T.CurvePath<T.Vector3>();
    const bend = new T.Vector3(x, 0, z);
    path.add(new T.LineCurve3(new T.Vector3(x, 0, height + stackDepth), bend));
    path.add(new T.LineCurve3(bend, new T.Vector3(x, outer, z)));
    add(
      "Insulated lead",
      new T.TubeGeometry(path, 80, 0.25, 8, false),
      new T.MeshStandardMaterial({ color: sign > 0 ? 0xc84332 : 0x272729 }),
      0,
      0,
      0,
    );
  }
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
) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  el.append(r.domElement);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 1, 2000);
  const center = new T.Vector3(split ? 33 : 0, 0, height / 2);
  camera.position
    .set(
      ...((split ? [220, 165, 338] : [160, 103, 161]) as [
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
  const electronics = ledAssembly(height, ledColor);
  electronics.position.set(split ? 103 : 0, 0, split ? 22 : 0);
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
    for (const obj of electronics.children)
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
    r.dispose();
    r.domElement.remove();
  };
}
