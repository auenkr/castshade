// Opens every catalog design in the built editor, waits until its parts and
// shadow are checked, and saves the pictures and figures used on the pages.
// Run "pnpm build" before and after. Pass design ids to update only those.
import { chromium } from "playwright";
import { preview } from "vite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { format } from "prettier";
import { designs } from "../src/catalog.ts";
import { results } from "../src/site/results.ts";

const wanted = process.argv.slice(2);
const queue = designs.filter((d) => !wanted.length || wanted.includes(d.id));
mkdirSync("public/catalog", { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
async function save(page, blobs, name) {
  for (const [file, data] of Object.entries(blobs))
    writeFileSync(`public/${name}${file}.webp`, Buffer.from(data, "base64"));
}
async function work() {
  const page = await browser.newPage({
    viewport: { width: 1320, height: 850 },
  });
  // Catch the 4K picture instead of downloading it.
  await page.addInitScript(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      if (blob.type === "image/png") window.picture = blob;
      return create(blob);
    };
  });
  for (let design; (design = queue.shift());) {
    await page.goto(base + "editor?design=" + design.id);
    await page.getByText("Ready to download").waitFor({ timeout: 90000 });
    if (design.front) {
      const closeup = await page
        .locator(".cover img.glow")
        .evaluate(async (image) => {
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 800;
          const context = canvas.getContext("2d");
          const surface = context.createLinearGradient(0, 0, 800, 800);
          surface.addColorStop(0, "#312e31");
          surface.addColorStop(1, "#262326");
          context.fillStyle = surface;
          context.fillRect(0, 0, 800, 800);
          context.imageSmoothingQuality = "high";
          context.drawImage(image, 60, 60, 680, 680);
          return canvas.toDataURL("image/webp", 0.94).split(",")[1];
        });
      await save(page, { "-front": closeup }, "catalog/" + design.id);
    }
    if (await page.locator(".rejected").count())
      throw Error(design.id + " was rejected");
    const text = await page.locator("body").innerText();
    results[design.id] = {
      match: Number(text.match(/(\d+)% shadow overlap/)[1]),
      depth: text.match(/Box depth ([\d.]+) mm/)[1],
    };
    await page.getByText("4K PNG").click();
    await page.waitForFunction(() => !!window.picture);
    const files = await page.evaluate(async () => {
      const out = {};
      for (const [name, size, quality] of [
        ["", 1000, 0.8],
        ["-small", 440, 0.76],
      ]) {
        const image = await createImageBitmap(window.picture, {
          resizeWidth: size,
          resizeHeight: size,
          resizeQuality: "high",
        });
        const c = document.createElement("canvas");
        c.width = c.height = size;
        c.getContext("2d").drawImage(image, 0, 0);
        out[name] = c.toDataURL("image/webp", quality).split(",")[1];
      }
      return out;
    });
    await save(page, files, "catalog/" + design.id);
    console.log(design.id, results[design.id]);
  }
}
await Promise.all([work(), work()]);
const page = await browser.newPage({ viewport: { width: 1526, height: 852 } });
await page.goto(base + "editor?design=dragon");
await page.getByText("Ready to download").waitFor({ timeout: 90000 });
await page.getByText("3D model").click();
await page.getByText("Explode").click();
for (let i = 0; i < 3; i++) await page.getByLabel("Zoom in").click();
await page.addStyleTag({
  content:
    "article > :not(.model) { display: none !important } .model { background: #242126 !important }",
});
await page.waitForTimeout(1500);
const shot = await page.locator("article").screenshot({ type: "png" });
const parts = await page.evaluate(async (data) => {
  const image = new Image();
  image.src = "data:image/png;base64," + data;
  await image.decode();
  const c = document.createElement("canvas");
  c.width = image.width;
  c.height = image.height;
  c.getContext("2d").drawImage(image, 0, 0);
  return c.toDataURL("image/webp", 0.85).split(",")[1];
}, shot.toString("base64"));
writeFileSync("public/box-parts.webp", Buffer.from(parts, "base64"));
const sorted = Object.fromEntries(
  designs.filter((d) => results[d.id]).map((d) => [d.id, results[d.id]]),
);
const [top, line] = readFileSync("src/site/results.ts", "utf8").split("\n");
writeFileSync(
  "src/site/results.ts",
  await format(
    `${top}\n${line.slice(0, line.indexOf("=") + 1)} ${JSON.stringify(sorted)};`,
    { parser: "typescript" },
  ),
);
await browser.close();
await server.close();
