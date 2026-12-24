import { penumbra, wallRGB } from "./lighting";
import { projectionIssue } from "./validation";
import { design, projectionLimits } from "./geometry";
import { parts, assembly, type PackedMesh } from "./model";
import { simulate, compare, HD } from "./simulator";

export type Request = {
  pixels: Uint8ClampedArray;
  threshold: number;
  invert: boolean;
  height: number;
  diameter: number;
  previewOnly?: boolean;
};
export type Response =
  | { stage: string }
  | { preview: Uint8ClampedArray<ArrayBuffer>; bridges: number }
  | { error: string }
  | {
      meshes: PackedMesh[];
      shadow: Uint8ClampedArray<ArrayBuffer>;
      overlap: number;
      limits: ReturnType<typeof projectionLimits>;
      bridges: number;
    };
function renderShadow(detail: Uint8Array, height: number, diameter: number) {
  const alpha = penumbra(detail, height, diameter);
  const shadow = new Uint8ClampedArray(detail.length * 4);
  for (let i = 0; i < detail.length; i++) {
    shadow[4 * i] = wallRGB[0];
    shadow[4 * i + 1] = wallRGB[1];
    shadow[4 * i + 2] = wallRGB[2];
    shadow[4 * i + 3] = alpha[i];
  }
  return shadow;
}
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    const { pixels, threshold, invert, height, diameter } = data;
    const d = design(pixels, threshold, invert, height, diameter);
    self.postMessage({ stage: "Checking seven printable parts…" });
    const items = parts(d);
    self.postMessage({ stage: "Simulating the wall shadow…" });
    const blocked = simulate(assembly(items, height, false), height, diameter);
    const { overlap } = compare(
      blocked,
      pixels,
      threshold,
      invert,
      height,
      diameter,
    );
    if (!overlap)
      throw Error("No matching silhouette. Adjust the crop or threshold.");
    const bridges = d.panels.reduce((n, p) => n + p.bridges, 0);
    // Show support bridges and panel details while the 4K pass runs.
    const preview = renderShadow(blocked, height, diameter);
    self.postMessage({ preview, bridges }, { transfer: [preview.buffer] });
    if (data.previewOnly) return;
    self.postMessage({ stage: "Rendering 4K projection…" });
    const detail = simulate(
      assembly(items, height, false),
      height,
      diameter,
      HD,
    );
    const shadow = renderShadow(detail, height, diameter);
    const meshes = items.map(({ geometry: g }) => ({
      position: g.getAttribute("position").array as Float32Array,
      index: g.index!.array as Uint16Array | Uint32Array,
    }));
    const result: Response = {
      meshes,
      limits: projectionLimits(pixels, threshold, invert, height, diameter),
      shadow,
      overlap,
      bridges,
    };
    self.postMessage(result, {
      transfer: [
        shadow.buffer,
        ...meshes.flatMap((m) => [m.position.buffer, m.index.buffer]),
      ],
    });
  } catch (error) {
    self.postMessage({ error: projectionIssue(error) });
  }
};
