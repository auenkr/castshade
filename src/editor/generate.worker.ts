import { penumbra, shade, wallRGB } from "./lighting";
import { projectionIssue } from "./validation";
import { rankDesigns, maxLedHeight } from "./autoHeight";
import { projectionLimits } from "./geometry";
import type { Corner } from "./led";
import { parts, assembly, type PackedMesh } from "./model";
import { simulate, compare, darkCorner, HD } from "./simulator";

export type Request = {
  pixels: Uint8ClampedArray;
  threshold: number;
  invert: boolean;
  diameter: number;
  previewOnly?: boolean;
};
export type Response =
  | { stage: string }
  | { preview: Uint8ClampedArray<ArrayBuffer>; bridges: number; height: number }
  | { error: string }
  | {
      height: number;
      corner: Corner;
      exposed: number;
      meshes: PackedMesh[];
      shadow: Uint8ClampedArray<ArrayBuffer>;
      overlap: number;
      limits: ReturnType<typeof projectionLimits>;
      bridges: number;
    };
function renderShadow(detail: Uint8Array, height: number, diameter: number) {
  const alpha = shade(penumbra(detail, height, diameter), height, diameter);
  const shadow = new Uint8ClampedArray(detail.length * 4);
  for (let i = 0; i < detail.length; i++) {
    shadow[4 * i] = wallRGB[0];
    shadow[4 * i + 1] = wallRGB[1];
    shadow[4 * i + 2] = wallRGB[2];
    shadow[4 * i + 3] = alpha[i];
  }
  return shadow;
}
function selectBox({ pixels, threshold, invert, diameter }: Request) {
  self.postMessage({ stage: "Optimizing LED position…" });
  const ranked = rankDesigns(pixels, threshold, invert, diameter);
  self.postMessage({ stage: "Checking printable parts and shadow…" });
  let failure: unknown;
  for (const { box } of ranked) {
    try {
      const items = parts(box);
      // Without the arm first, to find the corner where its shadow shows least.
      const blocked = simulate(
        assembly(items, box.height, false, "bottom left").slice(0, -1),
        box.height,
        diameter,
      );
      const { corner, exposed } = darkCorner(blocked, box.height, diameter);
      const built = assembly(items, box.height, false, corner);
      simulate(built.slice(-1), box.height, diameter).forEach(
        (v, i) => (blocked[i] |= v),
      );
      const { overlap } = compare(
        blocked,
        pixels,
        threshold,
        invert,
        box.height,
        diameter,
      );
      if (!overlap)
        throw Error("No matching silhouette. Adjust the crop or threshold.");
      return { items, built, blocked, overlap, box, corner, exposed };
    } catch (error) {
      failure ??= error;
    }
  }
  throw failure;
}
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    const { pixels, threshold, invert, diameter } = data;
    const {
      items,
      built,
      blocked,
      overlap,
      box: d,
      corner,
      exposed,
    } = selectBox(data);
    const height = d.height;
    const bridges = d.panels.reduce((n, p) => n + p.bridges, 0);
    // Show support bridges and panel details while the 4K pass runs.
    const preview = renderShadow(blocked, height, diameter);
    self.postMessage(
      { preview, bridges, height },
      { transfer: [preview.buffer] },
    );
    if (data.previewOnly) return;
    self.postMessage({ stage: "Rendering 4K projection…" });
    const detail = simulate(built, height, diameter, HD);
    const shadow = renderShadow(detail, height, diameter);
    const meshes = items.map(({ geometry: g }) => ({
      position: g.getAttribute("position").array as Float32Array,
      index: g.index!.array as Uint16Array | Uint32Array,
    }));
    const result: Response = {
      height,
      corner,
      exposed,
      meshes,
      limits: projectionLimits(
        pixels,
        threshold,
        invert,
        maxLedHeight,
        diameter,
      ),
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
