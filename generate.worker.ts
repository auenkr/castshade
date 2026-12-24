import { design } from "./geometry";
import { parts, assembly, type PackedMesh } from "./model";
import { simulate, compare, HD } from "./simulator";

export type Request = {
  pixels: Uint8ClampedArray;
  threshold: number;
  invert: boolean;
  height: number;
  diameter: number;
};
export type Response =
  | { stage: string }
  | { error: string }
  | {
      meshes: PackedMesh[];
      shadow: Uint8ClampedArray<ArrayBuffer>;
      overlap: number;
      bridges: number;
    };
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
    self.postMessage({ stage: "Rendering 4K projection…" });
    const detail = simulate(
      assembly(items, height, false),
      height,
      diameter,
      HD,
    );
    const shadow = new Uint8ClampedArray(detail.length * 4);
    for (let i = 0; i < detail.length; i++) {
      shadow[4 * i] = 25;
      shadow[4 * i + 1] = 23;
      shadow[4 * i + 2] = 25;
      shadow[4 * i + 3] = detail[i] * 255;
    }
    const meshes = items.map(({ geometry: g }) => ({
      position: g.getAttribute("position").array as Float32Array,
      index: g.index!.array as Uint16Array | Uint32Array,
    }));
    const result: Response = {
      meshes,
      shadow,
      overlap,
      bridges: d.panels.reduce((n, p) => n + p.bridges, 0),
    };
    self.postMessage(result, {
      transfer: [
        shadow.buffer,
        ...meshes.flatMap((m) => [m.position.buffer, m.index.buffer]),
      ],
    });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
