import { Mesh } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { assembly, partNames } from "../src/editor/model.ts";
import { gunzipSync } from "node:zlib";
import { penumbra } from "../src/editor/lighting.ts";
import { HD, simulate } from "../src/editor/simulator.ts";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { preview } from "vite";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
const dir = await mkdtemp(join(tmpdir(), "castshade-"));
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const p = await b.newPage({
    hasTouch: true,
    viewport: { width: 1320, height: 850 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(30000);
  const verified = p.getByText("Mesh verified");
  const generate = p.getByText("Generate shadow");
  const upload = p.locator("input[type=file]:not([aria-label])");
  const save = async (name) => {
    const dl = p.waitForEvent("download");
    await p.getByText("Export STL").click();
    const path = join(dir, name + ".zip");
    await (await dl).saveAs(path);
    const files = unzipSync(await readFile(path));
    assert.equal(
      Object.keys(files).filter((f) => f.endsWith(".stl")).length,
      6,
    );
    assert.ok(files["Wall template.svg"]);
    assert.equal(Object.keys(files).length, 8);
    return files;
  };
  const saveProjection = async (name) => {
    const png = p.waitForEvent("download");
    await p.getByText("4K PNG").click();
    await (await png).saveAs(join(dir, name + "-4K.png"));
  };
  // Hold generation to prove the wall responds independently of the worker.
  await p.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      if (window.pauseGeneration && args[0]?.diameter) {
        window.resumeGeneration = () => {
          window.pauseGeneration = false;
          delete window.resumeGeneration;
          send.apply(this, args);
        };
      } else send.apply(this, args);
    };
    window.pauseGeneration = location.search.includes("throne");
  });
  const draft = p.locator('.wall canvas[aria-label="Estimated shadow"]');
  await p.goto(server.resolvedUrls.local[0] + "?example=throne");
  await p.waitForFunction(() => !!window.resumeGeneration);
  assert.ok(await draft.isVisible());
  assert.ok(
    await draft.evaluate((c) => {
      const data = c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height).data;
      return data.some(
        (v, i) => i % 4 === 3 && v === 255 && i < data.length * 0.4,
      );
    }),
  );
  assert.ok(await p.getByText("Export STL").isDisabled());
  await p.evaluate(() => window.resumeGeneration());
  await p.locator('.wall canvas[width="800"]').waitFor();
  await verified.waitFor();
  assert.equal(await p.locator(".source b").innerText(), "Throne.svg");
  await save("Throne");
  await saveProjection("Throne");
  await p.goto(server.resolvedUrls.local[0]);
  await verified.waitFor();
  assert.equal(await p.locator(".source b").innerText(), "Zoro.svg");
  assert.equal(await p.locator(".wall .cover img").count(), 0);
  assert.equal(await upload.count(), 1);
  const face = await p.locator(".cover").boundingBox();
  const disc = await p.locator(".light").boundingBox();
  assert.ok(Math.abs(face.width / disc.width - 0.08) < 0.001);
  const initial = await p.locator(".measure").textContent();
  console.log(initial);
  assert.match(initial, /(8[5-9]|9[0-9])% shadow overlap/);
  await p.screenshot({ path: join(dir, "sample.png") });
  await p.context().setOffline(true);
  const tooltip = p.getByRole("tooltip");
  const helpFor = (name) =>
    p.getByRole("button", { name: "Help for " + name, exact: true });
  for (const [label, copy] of [
    ["Threshold", /cutoff/],
    ["Image scale", /Zooms/],
    ["Invert shadow", /Transparent/],
    ["Projection diameter", /wider circle/],
  ]) {
    await helpFor(label).hover();
    await tooltip.waitFor();
    assert.match(await tooltip.textContent(), copy);
    await p.keyboard.press("Escape");
    await tooltip.waitFor({ state: "hidden" });
  }
  await p.mouse.move(700, 400);
  await helpFor("Image scale").focus();
  await tooltip.waitFor();
  await p.keyboard.press("Escape");
  await tooltip.waitFor({ state: "hidden" });
  const original = await save("sample");
  const instructions = new TextDecoder().decode(original["Assembly.txt"]);
  assert.match(instructions, /Kingbright APT1608QWF\/D/);
  assert.match(instructions, /7.25 mm post/);
  assert.match(instructions, /20 mA/);
  assert.equal(
    await p
      .getByRole("button", { name: "White LED", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  // Swap two printed sides, then give one side its own image.
  const sideAt = (name) => p.locator("aside").getByLabel(name, { exact: true });
  const wallMask = () =>
    p.locator(".wall canvas").evaluate((el) => el.toDataURL());
  const beforeSwap = await wallMask();
  await sideAt("Top").selectOption({ label: "Side 2" });
  await verified.waitFor({ state: "hidden" });
  await verified.waitFor();
  assert.equal(await sideAt("Right").inputValue(), "0");
  assert.notEqual(await wallMask(), beforeSwap);
  const swapped = await save("swapped");
  assert.deepEqual(swapped["Top.stl"], original["Right.stl"]);
  assert.deepEqual(swapped["Right.stl"], original["Top.stl"]);
  for (const same of ["Bottom", "Left", "Wall plate", "Front cover"])
    assert.deepEqual(swapped[same + ".stl"], original[same + ".stl"]);
  assert.match(
    new TextDecoder().decode(swapped["Assembly.txt"]),
    /Top: side 2, Right: side 1/,
  );
  await p.getByTitle("Restore original sides").click();
  await verified.waitFor({ state: "hidden" });
  await verified.waitFor();
  assert.equal(await wallMask(), beforeSwap);
  const picker = p.waitForEvent("filechooser");
  await p.getByRole("button", { name: "Change image on left side" }).click();
  await (
    await picker
  ).setFiles({
    name: "bar.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="8" y="44" width="30" height="12"/></svg>',
    ),
  });
  await p.getByRole("option", { name: "Side 4 · bar.svg" }).first().waitFor({
    state: "attached",
  });
  await verified.waitFor();
  await p.screenshot({ path: join(dir, "sides.png") });
  const mixed = await save("mixed");
  assert.notDeepEqual(mixed["Left.stl"], original["Left.stl"]);
  for (const same of ["Top", "Right", "Bottom"])
    assert.deepEqual(mixed[same + ".stl"], original[same + ".stl"]);
  // At 52 cm the mixed sides use a shorter box than the original image would.
  // Restoring must keep that depth, so that printed sides still fit.
  const diameter = p.locator(
    'aside [aria-label="Projection diameter"] [role=slider]',
  );
  const setDiameter = async (cm) => {
    const from = Number(await diameter.getAttribute("aria-valuenow"));
    for (let i = 0; i < Math.abs(cm - from); i++)
      await diameter.press(cm < from ? "ArrowLeft" : "ArrowRight");
    assert.equal(await diameter.getAttribute("aria-valuenow"), String(cm));
    await verified.waitFor();
  };
  const depth = async () =>
    (await p.locator("aside").innerText()).match(/Box depth ([\d.]+) mm/)[1];
  await setDiameter(52);
  const held = await depth();
  assert.equal(held, "95.4");
  await p.getByTitle("Restore original sides").click();
  await verified.waitFor({ state: "hidden" });
  await verified.waitFor();
  assert.equal(await depth(), held);
  await setDiameter(75);
  await p.getByRole("button", { name: "Rose LED" }).click();
  await saveProjection("Rose");
  await p.getByRole("button", { name: "White LED", exact: true }).click();
  // Reproduce the screenshot and the 32 cm setting using actual slider events.
  const scale = p.locator('aside [aria-label="Image scale"]');
  assert.equal(
    await p.locator('aside [aria-label="LED distance from wall"]').count(),
    0,
  );
  assert.equal(await p.locator("aside [role=slider]").count(), 3);
  const bar = await scale.boundingBox();
  await p.mouse.click(
    bar.x + (bar.width * (288 - 20)) / 280,
    bar.y + bar.height / 2,
  );
  await verified.waitFor();
  assert.equal(
    await scale.locator("[role=slider]").getAttribute("aria-valuenow"),
    "288",
  );
  assert.equal(await p.locator(".rejected").count(), 0);
  await p.evaluate(() => {
    window.pauseGeneration = true;
  });
  await diameter.press("Home");
  await p.waitForFunction(() => !!window.resumeGeneration);
  assert.ok(await draft.isVisible());
  assert.match(await p.locator(".measure").innerText(), /32 cm/);
  assert.doesNotMatch(await p.locator(".measure").innerText(), /overlap/);
  assert.ok(await p.getByText("Export STL").isDisabled());
  assert.equal(await p.getByText("4K PNG").count(), 0);
  await p.evaluate(() => window.resumeGeneration());
  assert.equal(await p.locator(".light").isVisible(), true);
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "32");
  assert.match(await p.locator(".measure").innerText(), /32 cm/);
  assert.doesNotMatch(
    await p.locator("body").innerText(),
    /Degenerate face|Duplicate edge/,
  );
  const small = await save("32cm");
  assert.match(new TextDecoder().decode(small["Assembly.txt"]), /32 cm/);
  await diameter.press("End");
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "90");
  assert.match(
    await p
      .locator(".settingHelp")
      .filter({ hasText: "Box depth" })
      .innerText(),
    /Box depth [0-9]+\.4 mm/,
  );
  await p.getByTitle("Reset settings").click();
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "75");
  const light = p.locator(".light");
  const white = await light.evaluate(
    (el) => getComputedStyle(el).backgroundImage,
  );
  await p.getByRole("button", { name: "Blue LED" }).click();
  assert.notEqual(
    white,
    await light.evaluate((el) => getComputedStyle(el).backgroundImage),
  );
  await p.getByLabel("Custom LED color").fill("#4bff96");
  assert.equal(await p.locator(".swatches input").inputValue(), "#4bff96");
  const png = p.waitForEvent("download");
  await p.getByText("4K PNG").click();
  const photo = await readFile(await (await png).path());
  assert.equal(photo.readUInt32BE(16), 4096);
  assert.equal(photo.readUInt32BE(20), 4096);

  // Paste a multi-tone image straight into the page without a file picker.
  await p.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = c.height = 360;
    const ctx = c.getContext("2d");
    const shade = ctx.createLinearGradient(0, 0, 360, 360);
    shade.addColorStop(0, "#d0e2ec");
    shade.addColorStop(1, "#809698");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 360, 360);
    ctx.fillStyle = "#321208";
    ctx.beginPath();
    ctx.arc(180, 180, 102, 0, 2 * Math.PI);
    ctx.fill();
    const blob = await new Promise((resolve) => c.toBlob(resolve));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  });
  await p.keyboard.press("Control+v");
  await p.getByRole("button", { name: "Subject", exact: true }).waitFor();
  await p
    .locator(".cropDialog .cropNote")
    .filter({ hasText: "support bridge" })
    .waitFor();
  assert.ok(await generate.isEnabled());
  assert.equal(await p.locator(".source b").innerText(), "Zoro.svg");
  const removeBackground = p.getByRole("switch", { name: "Remove background" });
  const sourceAlpha = () =>
    p.locator(".cropStage canvas").evaluate((c) => {
      const ctx = c.getContext("2d");
      return [0.2, 0.5].map(
        (x) => ctx.getImageData(c.width * x, c.height / 2, 1, 1).data[3],
      );
    });
  assert.deepEqual(await sourceAlpha(), [255, 255]);
  await removeBackground.click();
  await p.locator(".cropStage.transparent").waitFor();
  await p.locator(".cropNote").filter({ hasText: "support bridge" }).waitFor();
  const [background, foreground] = await sourceAlpha();
  assert.ok(
    background < 30 && foreground > 225,
    "AI cutout should isolate the pasted subject",
  );
  await removeBackground.click();
  await p.locator(".cropStage.transparent").waitFor({ state: "detached" });
  assert.deepEqual(await sourceAlpha(), [255, 255]);
  await p.screenshot({ path: join(dir, "paste.png") });
  await p.getByRole("button", { name: "Contrast", exact: true }).click();
  assert.equal(
    await p
      .getByRole("button", { name: "Contrast", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: /^Paste/ }).click();
  await p
    .locator(".cropDialog .cropNote")
    .filter({ hasText: "support bridge" })
    .waitFor();
  await p.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(await p.locator(".source b").innerText(), "Zoro.svg");
  const dimensions = p.locator(".boxDimensions");
  assert.equal(await dimensions.count(), 0);
  await p.getByText("3D model").click();
  const checkDimensions = async () => {
    const size = new TextDecoder()
      .decode(original["Assembly.txt"])
      .match(/60 × 60 × [\d.]+ mm/)[0];
    assert.ok((await dimensions.innerText()).includes(size));
    const button = await p.locator(".expand").boundingBox();
    const badge = await dimensions.boundingBox();
    assert.ok(badge.y > button.y + button.height);
    assert.ok(Math.abs(badge.x + badge.width - button.x - button.width) < 1);
  };
  await checkDimensions();
  await p.getByText("See inside").click();
  await p.locator(".model canvas").waitFor();
  await p.getByText("Close box").click();
  await p.getByText("Explode").click();
  await p.mouse.move(800, 400);
  await p.mouse.down();
  await p.mouse.move(980, 430, { steps: 8 });
  await p.mouse.up();
  const fixture = {
    name: "circle.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="30"/></svg>',
    ),
  };
  await upload.setInputFiles(fixture);
  await generate.waitFor();
  assert.equal(await p.locator(".source b").innerText(), "Zoro.svg");
  await p.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(await p.locator(".source b").innerText(), "Zoro.svg");
  assert.equal(
    await p.getByText("3D model").getAttribute("aria-pressed"),
    "true",
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await checkDimensions();
  await upload.setInputFiles(fixture);
  await generate.waitFor();
  await p.getByRole("button", { name: "Silhouette" }).waitFor();
  assert.ok(await removeBackground.isDisabled());
  await p
    .locator(".cropDialog .cropNote")
    .filter({ hasText: "support bridge" })
    .waitFor();
  const thresholdHelp = p
    .locator("dialog")
    .getByRole("button", { name: "Help for Threshold" });
  await thresholdHelp.tap();
  await p.locator("dialog .settingTooltip").waitFor();
  assert.match(await tooltip.textContent(), /transparency alone/);
  const bubble = await p.locator(".settingTooltip").boundingBox();
  assert.ok(
    bubble.x >= 0 &&
      bubble.x + bubble.width <= 390 &&
      bubble.y >= 0 &&
      bubble.y + bubble.height <= 844,
  );
  await thresholdHelp.tap();
  await tooltip.waitFor({ state: "hidden" });
  await p.screenshot({ path: join(dir, "crop.png") });
  const stage = p.locator(".cropStage");
  const rect = await stage.boundingBox();
  const x = rect.x + rect.width * 0.5,
    y = rect.y + rect.height * 0.5;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 0.17 * rect.width, y);
  await p.mouse.up();
  await generate.click();
  await p.getByText("circle.svg").waitFor();
  await verified.waitFor();
  assert.equal(
    await p.getByText("Wall preview").getAttribute("aria-pressed"),
    "true",
  );
  // The circle has radius .24 of the image. Dragging it right by .17
  // should move its outer boundary past +.30 and away from -.20.
  const sample = await p.locator(".wall canvas").evaluate((c) => {
    const ctx = c.getContext("2d");
    return [0.3, 0.2, 0.8, 0.95].map(
      (u) => ctx.getImageData(u * c.width, c.height * 0.53, 1, 1).data[3],
    );
  });
  assert.deepEqual(sample, [0, 0, 255, 0]);
  await p.screenshot({ path: join(dir, "projected.png") });
  const updated = await save("crop");
  assert.notDeepEqual(original["Right.stl"], updated["Right.stl"]);
  const reloaded = partNames.map(
    (name) =>
      new Mesh(
        new STLLoader().parse(new Uint8Array(updated[name + ".stl"]).buffer),
      ),
  );
  const guide = new TextDecoder().decode(updated["Assembly.txt"]);
  const height = Number(guide.match(/LED center (\d+) mm/)[1]);
  assert.ok(height >= 60 && height <= 90);
  assert.ok(guide.includes((height + 11.4).toFixed(1) + " mm"));
  assert.ok(
    (
      await p
        .locator(".settingHelp")
        .filter({ hasText: "Box depth" })
        .innerText()
    ).includes((height + 11.4).toFixed(1) + " mm"),
  );
  const simulated = simulate(
    assembly(reloaded, height, false),
    height,
    750,
    HD,
  );
  const expected = penumbra(simulated, height, 750);
  const packed = await p.locator(".wall canvas").evaluate(async (c) => {
    if (
      c.width !== 4096 ||
      c.height !== 4096 ||
      getComputedStyle(c).filter !== "none"
    )
      throw Error("Expected native 4K mask");
    const rgba = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    const alpha = new Uint8Array(c.width * c.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[4 * i + 3];
    const gzip = new Blob([alpha])
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(gzip).arrayBuffer());
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 8192)
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
    return btoa(chunks.join(""));
  });
  const mask = gunzipSync(Buffer.from(packed, "base64"));
  assert.equal(mask.length, HD * HD);
  assert.ok(
    mask.some((v) => v > 0 && v < 255),
    "expected partially lit shadow edges",
  );
  assert.ok(
    mask.equals(expected),
    "reloaded STL should reproduce every 4K shadow opacity",
  );
  await p.getByText("Edit crop").click();
  await p.getByText("Reset crop").click();
  await generate.click();
  await verified.waitFor();
  const diameterBar = p.locator('aside [aria-label="Projection diameter"]');
  await diameterBar.scrollIntoViewIfNeeded();
  const bounds = await diameterBar.boundingBox();
  await p.mouse.click(
    bounds.x + (bounds.width * (48 - 32)) / (90 - 32),
    bounds.y + bounds.height / 2,
  );
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "48");
  await scale.scrollIntoViewIfNeeded();
  const smallBar = await scale.boundingBox();
  await p.mouse.click(
    smallBar.x + (smallBar.width * (29 - 20)) / 280,
    smallBar.y + smallBar.height / 2,
  );
  await verified.waitFor();
  assert.ok(Number(await diameter.getAttribute("aria-valuemin")) > 32);
  await scale.locator("[role=slider]").press("Home");
  await p.getByText(/Kept the last valid design/).waitFor();
  assert.equal(
    await scale.locator("[role=slider]").getAttribute("aria-valuenow"),
    "29",
  );
  await p.getByLabel("Dismiss message").click();
  const lastValid = await save("before-rejection");
  const beforeMask = await p
    .locator(".wall canvas")
    .evaluate((el) => el.toDataURL().slice(-1200));
  await p.getByRole("switch").click();
  await p.getByText(/Kept the last valid design/).waitFor();
  assert.equal(
    await p.getByRole("switch").getAttribute("aria-checked"),
    "false",
  );
  assert.equal(await p.getByText("Export STL").isEnabled(), true);
  assert.equal(
    await p
      .locator(".wall canvas")
      .evaluate((el) => el.toDataURL().slice(-1200)),
    beforeMask,
  );
  const after = await save("after-rejection");
  assert.deepEqual(after, lastValid);
  await upload.setInputFiles({
    ...fixture,
    name: "blank.svg",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="white"/></svg>',
    ),
  });
  await p.locator(".cropDialog [role=alert]").waitFor();
  assert.equal(await generate.isEnabled(), false);
  assert.ok(await removeBackground.isDisabled());
  await p.getByRole("button", { name: "Cancel", exact: true }).click();
  await p.getByTitle("Reset settings").click();
  await verified.waitFor();
  await upload.setInputFiles({
    ...fixture,
    name: "logo.svg",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#ffc330"/><circle cx="50" cy="50" r="30" fill="#371125"/></svg>',
    ),
  });
  await removeBackground.click();
  await p.locator(".cropStage.transparent").waitFor();
  assert.deepEqual(await sourceAlpha(), [0, 255]);
  await generate.click();
  await verified.waitFor();
  assert.equal(await p.locator(".source b").innerText(), "logo.svg");
  await p.getByText("Edit crop").click();
  await p.locator(".cropStage.transparent").waitFor();
  assert.equal(await removeBackground.getAttribute("aria-checked"), "true");
  assert.deepEqual(await sourceAlpha(), [0, 255]);
  await removeBackground.click();
  assert.deepEqual(await sourceAlpha(), [255, 255]);
  assert.deepEqual(errors, []);
  console.log("Offline production workflow passed. Artifacts in", dir);
} finally {
  await b.close();
  await server.close();
}
