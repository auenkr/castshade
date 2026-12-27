import { borderMask } from "./background";
import { isDark } from "./geometry";
import SubjectWorker from "./subject.worker?worker&inline";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

export type Artwork = HTMLCanvasElement | HTMLImageElement;
export type Mode = "tones" | "subject";
export type Settings = {
  removeBackground?: boolean;
  mode: Mode;
  threshold: number;
  inverse: boolean;
};
export type Prepared = {
  original: Artwork;
  subject?: HTMLCanvasElement;
  cutout?: { image: HTMLCanvasElement; silhouette: HTMLCanvasElement };
  suggested: Settings;
  tones: Settings;
  transparent: boolean;
  scale: number; // image scale to start with, in percent
};
export const subjectSettings: Settings = {
  mode: "subject",
  threshold: 50,
  inverse: false,
};
const size = 320;
let detector: Worker | undefined;
let id = 0;
type Mask = Uint8ClampedArray | undefined;
const waiting = new Map<number, (mask: Mask) => void>();
function disable() {
  detector?.terminate();
  detector = undefined;
  for (const done of waiting.values()) done(undefined);
  waiting.clear();
}
// Load first-party static assets once. Only local pixel arrays enter the worker.
export function warmup() {
  if (detector) return;
  try {
    detector = new SubjectWorker();
    detector.onmessage = ({ data }) => {
      if (data.unavailable) {
        disable();
        return;
      }
      waiting.get(data.id)?.(data.mask);
      waiting.delete(data.id);
    };
    detector.onerror = disable;
    detector.postMessage({
      model: new URL("/models/u2netp.onnx", document.baseURI).href,
      wasm: new URL(wasmUrl, document.baseURI).href,
    });
  } catch {
    disable();
  }
}
function detect(pixels: Uint8ClampedArray) {
  return new Promise<Mask>((done) => {
    if (!detector) return done(undefined);
    const job = ++id;
    const timer = setTimeout(() => {
      waiting.delete(job);
      done(undefined);
    }, 15000);
    waiting.set(job, (result) => {
      clearTimeout(timer);
      done(result);
    });
    detector.postMessage({ id: job, pixels }, [pixels.buffer as ArrayBuffer]);
  });
}
function surface(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
// Otsu separation chooses a brightness cutoff without assuming a white page.
export function suggest(pixels: Uint8ClampedArray) {
  const hist = new Uint32Array(256);
  let total = 0,
    sum = 0,
    clear = 0,
    edge = 0,
    edges = 0;
  const width = Math.sqrt(pixels.length / 4);
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) {
      clear++;
      continue;
    }
    const l = Math.round(
      0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2],
    );
    hist[l]++;
    sum += l;
    total++;
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width);
    if (x < 4 || y < 4 || x >= width - 4 || y >= width - 4) {
      edge += l;
      edges++;
    }
  }
  let count = 0,
    left = 0,
    best = 0,
    cut = 128,
    dark = 0,
    bright = 0;
  for (let j = 0; j < 255; j++) {
    count += hist[j];
    left += hist[j] * j;
    if (!count || total === count) continue;
    const lo = left / count,
      hi = (sum - left) / (total - count);
    const variance = count * (total - count) * (lo - hi) ** 2;
    if (variance > best) {
      best = variance;
      cut = (lo + hi) / 2;
      dark = lo;
      bright = hi;
    }
  }
  const transparent = clear > width * width * 0.015 && total > 0;
  const tones: Settings = {
    mode: "tones",
    threshold: Math.min(99, Math.max(1, Math.round(cut / 2.55))),
    inverse: transparent ? sum / total > cut : edges > 0 && edge / edges < cut,
  };
  const photo = hist.filter((n) => n > 8).length > 45;
  // Two-tone art has many shades along its smooth edges, but few pixels in them.
  // Its details are cut by tone. Finding one subject would fill them in.
  const between = hist.reduce(
    (n, k, l) =>
      Math.min(Math.abs(l - dark), Math.abs(l - bright)) > 32 ? n + k : n,
    0,
  );
  const twoTone = bright - dark > 100 && between < 0.15 * total;
  return { transparent, tones, photo, twoTone };
}
// A square silhouette that runs off its own edge should also run off the light.
// Any margin would end it in a straight line.
function startScale(
  pixels: Uint8ClampedArray,
  { threshold, inverse }: Settings,
) {
  let dark = 0;
  for (let i = 0; i < size; i++)
    for (const p of [i, size * (size - 1) + i, size * i, size * i + size - 1])
      dark += +isDark(pixels, 4 * p, threshold * 2.55, inverse);
  const share = dark / (4 * size);
  return share > 0.02 && share < 0.5 ? 100 : 80;
}
function silhouette(image: HTMLCanvasElement) {
  const canvas = surface(image.width, image.height);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, image.width, image.height);
  return canvas;
}
function makeCutout(original: HTMLCanvasElement, alpha: Uint8ClampedArray) {
  const mask = surface(size, size);
  const ctx = mask.getContext("2d")!;
  const data = ctx.createImageData(size, size);
  for (let i = 0; i < alpha.length; i++) data.data[4 * i + 3] = alpha[i];
  ctx.putImageData(data, 0, 0);
  const image = surface(original.width, original.height);
  const dest = image.getContext("2d")!;
  dest.drawImage(original, 0, 0);
  dest.globalCompositeOperation = "destination-in";
  dest.drawImage(mask, 0, 0, image.width, image.height);
  return { image, silhouette: silhouette(image) };
}

export async function prepare(
  im: HTMLImageElement,
  onEstimate: (image: Artwork, settings: Settings) => void,
): Promise<Prepared> {
  const shrink = Math.min(
    1,
    2048 / Math.max(im.naturalWidth, im.naturalHeight),
  );
  const original = surface(
    Math.max(1, Math.round(im.naturalWidth * shrink)),
    Math.max(1, Math.round(im.naturalHeight * shrink)),
  );
  original
    .getContext("2d")!
    .drawImage(im, 0, 0, original.width, original.height);
  const small = surface(size, size);
  const ctx = small.getContext("2d")!;
  ctx.drawImage(original, 0, 0, size, size);
  const pixels = ctx.getImageData(0, 0, size, size).data;
  const { tones, transparent, photo, twoTone } = suggest(pixels);
  let subject: HTMLCanvasElement | undefined;
  let cutout: Prepared["cutout"];
  if (transparent) {
    subject = silhouette(original);
  } else {
    const flat = borderMask(pixels, size);
    if (flat) cutout = makeCutout(original, flat);
    if (photo || flat === undefined) {
      onEstimate(original, tones);
      const scores = await detect(pixels);
      if (scores) {
        if (!cutout)
          cutout = makeCutout(
            original,
            scores.map((v) => 255 - v),
          );
        const data = ctx.createImageData(size, size);
        for (let i = 0; i < scores.length; i++) {
          data.data[4 * i] =
            data.data[4 * i + 1] =
            data.data[4 * i + 2] =
              scores[i];
          data.data[4 * i + 3] = 255;
        }
        ctx.putImageData(data, 0, 0);
        subject = surface(original.width, original.height);
        subject
          .getContext("2d")!
          .drawImage(small, 0, 0, subject.width, subject.height);
      }
    }
  }
  const suggested =
    subject && (transparent || !twoTone) ? subjectSettings : tones;
  const drawing = (twoTone || !photo) && original.width === original.height;
  const scale = drawing ? startScale(pixels, tones) : 80;
  return { original, subject, suggested, tones, transparent, cutout, scale };
}
export function sourceFor(p: Prepared, settings: Settings) {
  if (settings.removeBackground && p.cutout)
    return settings.mode === "subject" ? p.cutout.silhouette : p.cutout.image;
  return settings.mode === "subject" && p.subject ? p.subject : p.original;
}
