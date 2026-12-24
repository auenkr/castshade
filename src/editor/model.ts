import { mount, mountingTemplate, wallPlate } from "./wallPlate.ts";
import { ledSpec, stackDepth } from "./led.ts";
import * as T from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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
function wireTube(height: number) {
  const shape = new T.Shape();
  shape.absarc(0, 0, 4, 0, Math.PI * 2, false);
  const bore = new T.Path();
  bore.absarc(0, 0, 2.5, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  const g = new T.ExtrudeGeometry(shape, {
    depth: lid(height) - height - stackDepth,
    bevelEnabled: false,
    curveSegments: 32,
  });
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  return mergeVertices(g);
}
// Print outside face down. A blind groove on the inside carries the pair
// from the center bore to the top edge without cutting the outside skin.
function frontCover() {
  const w = ledSpec.channelWidth / 2,
    z = plate - ledSpec.channelDepth;
  const corners = (r: number, bottom: number, top: number, h: number) => [
    -r,
    bottom,
    h,
    r,
    bottom,
    h,
    r,
    top,
    h,
    -r,
    top,
    h,
  ];
  const groove = (h: number) => [
    w,
    outer,
    h,
    -w,
    outer,
    h,
    w,
    -w,
    h,
    -w,
    -w,
    h,
  ];
  const g = new T.BufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        ...corners(outer, -outer, outer, 0),
        ...corners(outer, -outer, outer, plate),
        ...groove(plate),
        ...groove(z),
      ],
      3,
    ),
  );
  const faces: number[] = [];
  function quad(a: number, b: number, c: number, d: number) {
    faces.push(a, b, c, a, c, d);
  }
  quad(3, 2, 1, 0);
  quad(0, 1, 5, 4);
  quad(1, 2, 6, 5);
  quad(3, 0, 4, 7);
  // Upper edge, split around the cable exit.
  quad(3, 7, 9, 13);
  quad(2, 12, 8, 6);
  quad(2, 3, 13, 12);
  quad(4, 5, 10, 11);
  quad(5, 6, 8, 10);
  quad(4, 11, 9, 7);
  quad(10, 8, 12, 14);
  quad(11, 10, 14, 15);
  quad(9, 11, 15, 13);
  quad(14, 12, 13, 15);
  g.setIndex(faces);
  return g;
}
export function parts(d: Design) {
  const items = [
    wallPlate(),
    wireTube(d.height),
    frontCover(),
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

1. Print seven parts in mm as supplied (wall plate rim up, cover groove up) using opaque matte filament. Use a 0.4 mm nozzle, variable line width, 0.08 mm layers and solid fill. Check thin bridges and sloped cuts in your slicer. Keep the four panels labeled as you remove them.

2. Print Wall template.svg at 100% and verify its 20 mm scale. Test the wall plate before assembly. Use two level pan-head screws ${mountSpacing} mm apart with anchors appropriate to the wall and load. Check for hidden utilities before drilling. Use 3.5–4 mm shanks and 7–8.5 mm heads. Start with ${(plate + 0.2).toFixed(1)} mm under each head and adjust for a snug fit. With the rim facing the room, fit the lower Ø${mount.entry} mm openings over the heads and slide down ${mount.travel} mm into the ${mount.slot} mm slots. Verify both heads engage. Lift to remove before bonding.

3. Use one ${ledSpec.part} white LED on a separate Ø10 × 1 mm round PCB with rear contacts inside the Ø5 mm bore. Use the manufacturer footprint (two 0.8 × 0.8 mm pads with 0.85 mm gap). Center the LED horizontally, long axis left to right. Solder the LED and leads before mounting. Use an external regulated 20 mA constant-current LED driver with suitable voltage compliance (3.3 V typical, 4 V maximum forward drop at 20 mA). Observe polarity. Never connect directly to 5 V or mains.

Glue the PCB back to one end of the Ø8 × ${(lid(height) - height - stackDepth).toFixed(2)} mm tube. Feed two fine insulated leads (each ≤0.6 mm OD) through the bore. Lay them in the 2 × 1.2 mm inner cover groove, exiting at the top edge. Center the tube over the groove start and bond it to the inside of the cover. The LED lens must face the wall, ${height} mm from it. Check the spacing before bonding and keep glue off the lens. Provide strain relief and seal the cable exit against light leaks.

4. Looking at the wall, fit Top, Right, Bottom and Left clockwise. The print-bed face goes outside. Fit the narrow solid band at print Y = 0 around the ${mount.rimHeight} mm raised rim, with the wide keyhole openings at the bottom. Seat all four edges flat on the plate. Bond them after the dry fit. The wide solid band meets the front cover. Dry-fit the 45° corners, tape and test coverage and temperature in the dark, then bond the edges. Secure the opaque cover after checking alignment. Avoid adhesive in the openings. After the adhesive cures, hang the box and check both screws are seated. Leave cable slack for removal.

5. Print Front artwork.png at ${2 * outer} × ${2 * outer} mm on adhesive paper. Apply it to the smooth outside face with the wire exit at the top. The STL stays opaque and carries no color.`;
}
export function archive(
  items: ReturnType<typeof parts>,
  instructions: string,
  artwork?: Uint8Array,
) {
  const files: Record<string, Uint8Array> = {
    "Assembly.txt": strToU8(instructions),
    "Wall template.svg": strToU8(mountingTemplate()),
  };
  if (artwork) files["Front artwork.png"] = artwork;
  for (const item of items) {
    const data = new STLExporter().parse(item, { binary: true });
    files[item.name + ".stl"] = new Uint8Array(data.buffer);
  }
  return zipSync(files, { level: 4 });
}
export function download(
  items: ReturnType<typeof parts>,
  instructions: string,
  coverUrl: string,
) {
  const png = Uint8Array.from(atob(coverUrl.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(archive(items, instructions, png))], {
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
    if (i === 1)
      obj.position.set(split ? 103 : 0, 0, height + stackDepth + gap);
    if (i === 2) {
      obj.rotation.y = Math.PI;
      obj.position.z = lid(height) + plate + gap;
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
  const lensDepth = spec.depth - spec.base;
  add(
    spec.part,
    new T.BoxGeometry(spec.lensWidth, spec.height, lensDepth),
    new T.MeshBasicMaterial({ color }),
    0,
    0,
    height + lensDepth / 2,
  );
  add(
    "Substrate",
    new T.BoxGeometry(spec.width, spec.height, spec.base),
    new T.MeshStandardMaterial({ color: 0xe6dfcb }),
    0,
    0,
    height + spec.depth - spec.base / 2,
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
    height + spec.depth + spec.boardDepth / 2,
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
  artwork: HTMLCanvasElement,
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
  // The cover prints outside down and rotates 180° during assembly.
  // Undo that rotation on the decal so text reads correctly from the room.
  const texture = new T.CanvasTexture(artwork);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const decal = new T.Mesh(
    new T.PlaneGeometry(2 * outer, 2 * outer),
    new T.MeshStandardMaterial({ map: texture, roughness: 0.9 }),
  );
  decal.rotation.y = Math.PI;
  decal.position.z = -0.02;
  built[2].add(decal);
  scene.add(...built.filter((_, i) => !cutaway || i < 2 || i > 4));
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
    texture.dispose();
    decal.geometry.dispose();
    decal.material.dispose();
    for (const obj of electronics.children)
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
    r.dispose();
    r.domElement.remove();
  };
}
