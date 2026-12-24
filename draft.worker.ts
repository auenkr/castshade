import { design, lit } from "./geometry";
self.onmessage = ({ data }) => {
  const { pixels, height, diameter, settings, size } = data;
  try {
    const d = design(
      pixels,
      settings.threshold * 2.55,
      settings.inverse,
      height,
      diameter,
    );
    const preview = new Uint8ClampedArray(size * size * 4);
    let litPixels = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        if (
          lit(
            d,
            ((x + 0.5) / size - 0.5) * diameter,
            (0.5 - (y + 0.5) / size) * diameter,
          )
        ) {
          litPixels++;
          continue;
        }
        preview[i] = 25;
        preview[i + 1] = 23;
        preview[i + 2] = 25;
        preview[i + 3] = 255;
      }
    if (!litPixels)
      throw Error("No openings remain. Adjust the threshold or crop.");
    self.postMessage(
      { preview, bridges: d.panels.reduce((n, p) => n + p.bridges, 0) },
      { transfer: [preview.buffer] },
    );
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
