import * as T from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { zipSync, strToU8 } from "fflate";
import { mesh } from "./geometry.ts";
export function parts(mask: Uint8Array, depth: number) {
  return [null, mask].map((m) => {
    const { points, faces } = mesh(m, depth);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
    g.setIndex(faces);
    return new T.Mesh(
      g,
      new T.MeshStandardMaterial({
        color: m ? 0xbcbab5 : 0x797b82,
        flatShading: true,
      }),
    );
  });
}
export function guide(depth: number, distance: number) {
  return `Print both STLs in millimeters, flat as supplied. Use opaque filament, a 0.4 mm nozzle, 0.2 mm layers and solid fill. Check thin lines and overhangs in your slicer. Allow a bed at least 140 × 140 mm plus any brim.

Box 128 × 128 × ${depth + 2.4} mm. Fit a low-power, current-limited, wide-angle 5 mm LED through the 5.6 mm square rear opening. Align its emitting point with the inner back surface, centered ${depth} mm behind the stencil. Secure externally with an insulating adhesive. Use an external low-voltage supply and follow the LED manufacturer's rating. No mains or hot bulbs.

Center the smaller face of the stencil on the rim with the mirrored image upright when viewed from outside. Tape first, test, then glue. Aim the front at a parallel wall ${distance} cm from the emitter. Expected light circle diameter about ${Math.round((121.6 * distance) / depth)} cm. The preview assumes a point source. LED size, beam angle, placement and material affect sharpness. Verify fit and temperature before permanent assembly.`;
}
export function download(
  items: ReturnType<typeof parts>,
  instructions: string,
) {
  const files: Record<string, Uint8Array> = {
    "Assembly.txt": strToU8(instructions),
  };
  items.forEach((item, i) => {
    const data = new STLExporter().parse(item, { binary: true });
    files[i ? "Stencil.stl" : "Housing.stl"] = new Uint8Array(data.buffer);
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(zipSync(files))], { type: "application/zip" }),
  );
  link.download = "Shadowform.zip";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
export function render(
  el: HTMLDivElement,
  items: ReturnType<typeof parts>,
  depth: number,
  zoom: number,
  split: boolean,
) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  el.append(r.domElement);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 1, 2000);
  camera.position.set(145, 105, 260);
  const controls = new OrbitControls(camera, r.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  const light = new T.DirectionalLight(0xfff3da, 2.3);
  light.position.set(4, 9, 6);
  scene.add(light, new T.HemisphereLight(0xffffff, 0x807870, 1.65));
  items.forEach((item, i) => {
    const obj = item.clone();
    obj.position.z = (i ? 1 : -1) * ((depth + 2.4) / 2 + (split ? 32 : 0));
    scene.add(obj);
    if (!i) {
      const led = new T.Mesh(
        new T.SphereGeometry(2.5),
        new T.MeshBasicMaterial({ color: 0xffcd76 }),
      );
      led.position.z = 2.4;
      obj.add(led);
    }
  });
  const draw = () => r.render(scene, camera);
  controls.addEventListener("change", draw);
  const observer = new ResizeObserver(() => {
    const w = el.clientWidth,
      h = el.clientHeight;
    camera.aspect = w / h;
    camera.zoom = (zoom / 100) * Math.min(1, camera.aspect) * 0.86;
    camera.updateProjectionMatrix();
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.setSize(w, h);
    draw();
  });
  observer.observe(el);
  return () => {
    observer.disconnect();
    controls.dispose();
    r.dispose();
    r.domElement.remove();
  };
}
