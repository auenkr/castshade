import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";

env.wasm.numThreads = 1;
env.logLevel = "error";
let session: Promise<InferenceSession>;
async function init(model: string, wasm: string) {
  const read = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw Error("Asset unavailable");
    return r.arrayBuffer();
  };
  const [weights, binary] = await Promise.all([read(model), read(wasm)]);
  env.wasm.wasmBinary = binary;
  return InferenceSession.create(weights, { executionProviders: ["wasm"] });
}

self.onmessage = async ({ data }) => {
  if (data.model) {
    session = init(data.model, data.wasm);
    session.catch(() => self.postMessage({ unavailable: true }));
    return;
  }
  try {
    const model = await session;
    const pixels: Uint8ClampedArray = data.pixels;
    const n = 320 * 320;
    const values = new Float32Array(n * 3);
    const means = [0.485, 0.456, 0.406],
      std = [0.229, 0.224, 0.225];
    for (let c = 0; c < 3; c++)
      for (let i = 0; i < n; i++)
        values[c * n + i] = (pixels[i * 4 + c] / 255 - means[c]) / std[c];
    const tensor = new Tensor("float32", values, [1, 3, 320, 320]);
    const output = await model.run({ [model.inputNames[0]]: tensor });
    const scores = output[model.outputNames[0]].data as Float32Array;
    let min = 1,
      max = 0;
    for (const score of scores) {
      min = Math.min(min, score);
      max = Math.max(max, score);
    }
    if (max - min < 0.1) throw Error("No clear subject");
    const mask = Uint8ClampedArray.from(
      scores,
      (s) => 255 * (1 - (s - min) / (max - min)),
    );
    self.postMessage({ id: data.id, mask }, { transfer: [mask.buffer] });
  } catch {
    self.postMessage({ id: data.id });
  }
};
