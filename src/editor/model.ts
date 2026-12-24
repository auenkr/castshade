import * as T from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { zipSync, strToU8 } from "fflate";
import {
  axes,
  postGap,
  mountSpacing,
  lid,
  names,
  outer,
  panelMesh,
  plate,
  type Design,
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
function hardware(post: boolean, height: number) {
  const shape = new T.Shape();
  if (post) shape.absarc(0, 0, 4, 0, Math.PI * 2, false);
  else {
    shape.moveTo(-outer, -outer);
    shape.lineTo(outer, -outer);
    shape.lineTo(outer, outer);
    shape.lineTo(-outer, outer);
    shape.closePath();
  }
  function hole(x: number, r: number) {
    const p = new T.Path();
    p.absarc(x, 0, r, 0, Math.PI * 2, true);
    shape.holes.push(p);
  }
  hole(0, 2.5);
  if (!post) {
    hole(-mountSpacing / 2, 2.2);
    hole(mountSpacing / 2, 2.2);
  }
  const g = new T.ExtrudeGeometry(shape, {
    depth: post ? height - postGap - plate : plate,
    bevelEnabled: false,
    curveSegments: 32,
  });
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  return mergeVertices(g);
}
export function parts(d: Design) {
  const cap = new T.BoxGeometry(outer * 2, outer * 2, plate).translate(
    0,
    0,
    plate / 2,
  );
  cap.deleteAttribute("normal");
  cap.deleteAttribute("uv");
  const items = [
    hardware(false, d.height),
    hardware(true, d.height),
    mergeVertices(cap),
    ...d.panels.map((p) => {
      const { points, faces } = panelMesh(p, d.height);
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
      g.setIndex(faces);
      return g;
    }),
  ];
  return items.map((g, i) => {
    validateMesh(g);
    return makeMesh(g, i);
  });
}
function makeMesh(g: T.BufferGeometry, i: number) {
  const obj = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      color: [0x757980, 0xffb75e, 0xddd9d1][i] ?? 0xb2b4b8,
      flatShading: true,
    }),
  );
  obj.name = ["Wall plate", "Wire tube", "Front cover", ...names][i];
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

1. Print seven parts in mm as supplied using opaque matte filament. Use a 0.4 mm nozzle, variable line width, 0.08 mm layers and solid fill. Check thin bridges and sloped cuts in your slicer. Keep the four panels labeled as you remove them.

2. Use a suitable wall fixing through each Ø4.4 mm hole, ${mountSpacing} mm apart horizontally. Seat the rear plate flush on a flat wall. Feed insulated extra-low-voltage leads through the wall behind the Ø5 mm center hole. Check for hidden utilities before drilling. No mains wiring inside the box.

3. Glue the Ø8 mm hollow post over the center hole. Route both wires up its Ø5 mm bore. Secure a tiny, current-limited radial LED on insulated leads with its emitting center ${postGap} mm above the post. Use an approximately 1 mm emitting area to limit blur at this magnification. Keep the leads centered and secure. Use a low-power source that emits sideways and back toward the wall in all directions. Test coverage and temperature with an external low-voltage supply.

4. Looking at the wall, fit Top, Right, Bottom and Left clockwise. The print-bed face goes outside. The narrow solid band at print Y = 0 meets the wall plate. The wide solid band meets the front cover. Dry-fit the 45° corners, tape and test in the dark, then bond the edges. Secure the opaque cover after checking alignment. Avoid adhesive in the openings.`;
}
export function archive(items: ReturnType<typeof parts>, instructions: string) {
  const files: Record<string, Uint8Array> = {
    "Assembly.txt": strToU8(instructions),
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
  link.download = "Shadowform.zip";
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
    if (i === 1) obj.position.z = plate;
    if (i === 2) {
      obj.position.z = lid(height) + gap;
      obj.position.x = split ? 103 : 0;
    }
    if (i >= 3) {
      const [nx, ny] = axes[i - 3];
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
  scene.add(...built.filter((_, i) => !cutaway || i < 2 || i > 4));
  const led = new T.Mesh(
    new T.SphereGeometry(2.5),
    new T.MeshBasicMaterial({ color: ledColor }),
  );
  led.position.z = height;
  const glow = new T.PointLight(ledColor, 4200);
  glow.position.copy(led.position);
  scene.add(led, glow);
  const leads = [-1, 1].map((x) => {
    const wire = new T.Mesh(
      new T.CylinderGeometry(0.35, 0.35, postGap),
      new T.MeshBasicMaterial({ color: 0x373737 }),
    );
    wire.rotation.x = Math.PI / 2;
    wire.position.set(x, 0, height - postGap / 2);
    scene.add(wire);
    return wire;
  });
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
    for (const obj of [led, ...leads]) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
    r.dispose();
    r.domElement.remove();
  };
}
