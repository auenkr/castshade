import { Mesh } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { assembly, partNames } from "../src/editor/model.ts";
import { gunzipSync } from "node:zlib";
import { penumbra, shade } from "../src/editor/lighting.ts";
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
const editor = server.resolvedUrls.local[0] + "editor";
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
  const verified = p.getByText("Ready to download");
  const generate = p.getByText("Generate shadow");
  const upload = p.locator("input[type=file]:not([aria-label])");
  const save = async (name) => {
    const dl = p.waitForEvent("download");
    await p.getByText("Download STL files").click();
    const path = join(dir, name + ".zip");
    await (await dl).saveAs(path);
    const files = unzipSync(await readFile(path));
    assert.equal(
      Object.keys(files).filter((f) => f.endsWith(".stl")).length,
      7,
    );
    assert.ok(files["Wall template.svg"]);
    assert.equal(Object.keys(files).length, 9);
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
    window.pauseGeneration = location.search.includes("loki");
  });
  const draft = p.locator('.wall canvas[aria-label="Estimated shadow"]');
  await p.goto(editor + "?design=loki");
  await p.waitForFunction(() => !!window.resumeGeneration);
  assert.ok(await draft.isVisible());
  const layers = p.locator(".validationNote .layerLoader");
  assert.ok(await layers.isVisible());
  await p.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await layers.evaluate(
      (element) => getComputedStyle(element, "::before").animationName,
    ),
    "none",
  );
  await p.emulateMedia({ reducedMotion: "no-preference" });
  assert.equal(
    await layers.evaluate(
      (element) => getComputedStyle(element, "::before").animationName,
    ),
    "seatLayer",
  );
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
  assert.ok(await p.getByText("Download STL files").isDisabled());
  await p.evaluate(() => window.resumeGeneration());
  await p.locator('.wall canvas[width="800"]').waitFor();
  await verified.waitFor();
  await layers.waitFor({ state: "detached" });
  assert.equal(
    await p.locator(".source b").innerText(),
    "Loki, god of mischief",
  );
  await p.locator(".cover img.glow").waitFor();
  const loki = await save("Loki");
  await saveProjection("Loki");
  await p.goto(editor);
  await verified.waitFor();
  assert.equal(
    await p.locator(".source b").innerText(),
    "Three-sword swordsman",
  );
  assert.equal(await p.locator(".wall .cover img:not(.glow)").count(), 0);
  assert.equal(await upload.count(), 1);
  const face = await p.locator(".cover").boundingBox();
  const disc = await p.locator(".light").boundingBox();
  assert.ok(Math.abs(face.width / disc.width - 120 / 730) < 0.001);
  const initial = await p.locator(".measure").textContent();
  console.log(initial);
  assert.match(initial, /73 cm/);
  assert.match(initial, /(8[5-9]|9[0-9])% match/);
  assert.equal(await p.locator(".swatches input").inputValue(), "#00ff1e");
  assert.deepEqual(
    await p
      .locator("aside [role=slider]")
      .evaluateAll((all) => all.map((el) => el.ariaValueNow)),
    ["75", "79", "73"],
  );
  // The front picture glows with the lamp and can be switched off.
  const frontPicture = p.getByRole("switch", { name: "Front picture" });
  assert.equal(await p.locator(".cover .glow").count(), 1);
  const centerOf = async (name) => {
    await saveProjection(name);
    const png = await readFile(join(dir, name + "-4K.png"));
    return p.evaluate(async (data) => {
      const image = await createImageBitmap(
        await (await fetch("data:image/png;base64," + data)).blob(),
      );
      const c = new OffscreenCanvas(1, 1);
      // The bandana, 13 mm above the center.
      c.getContext("2d").drawImage(image, -2048, -(2048 - (13 / 730) * 3850));
      return [...c.getContext("2d").getImageData(0, 0, 1, 1).data];
    }, png.toString("base64"));
  };
  assert.ok((await centerOf("Zoro"))[1] > 120);
  await frontPicture.click();
  assert.equal(await p.locator(".cover .glow").count(), 0);
  assert.ok((await centerOf("Zoro-plain"))[1] < 90);
  const plainFront = await save("plain-front");
  assert.notDeepEqual(loki["Front cover.stl"], plainFront["Front cover.stl"]);
  await frontPicture.click();
  await p.screenshot({ path: join(dir, "sample.png") });
  await p.context().setOffline(true);
  const tooltip = p.getByRole("tooltip");
  const helpFor = (name) =>
    p.getByRole("button", { name: "Help for " + name, exact: true });
  for (const [label, copy] of [
    ["Threshold", /cutoff/],
    ["Image scale", /Zooms/],
    ["Invert shadow", /Transparent/],
    ["Shadow width", /wider circle/],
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
  assert.notDeepEqual(
    original["Front cover.stl"],
    plainFront["Front cover.stl"],
  );
  assert.deepEqual(original["Top.stl"], plainFront["Top.stl"]);
  assert.deepEqual(original["Wall plate.stl"], plainFront["Wall plate.stl"]);
  const instructions = new TextDecoder().decode(original["Assembly.txt"]);
  assert.match(instructions, /Kingbright APT1608ZGC LED \(green\)/);
  assert.match(instructions, /Print everything in black/);
  assert.match(
    new TextDecoder().decode(plainFront["Assembly.txt"]),
    /Push the foot of the arm straight in until it clicks/,
  );
  assert.match(instructions, /20 mA/);
  assert.match(instructions, /until it clicks/);
  assert.match(instructions, /out sideways at either edge/);
  assert.doesNotMatch(instructions, /M2/);
  const diameter = p
    .locator("aside")
    .getByRole("slider", { name: "Shadow width" });
  await p.getByRole("button", { name: "See how to build it" }).waitFor();
  await p.getByRole("button", { name: "Red LED" }).click();
  // The last ZIP lists another LED, so it no longer counts.
  await verified.waitFor();
  // Undo covers the light as well.
  const undo = p.getByRole("button", { name: "Undo" });
  const color = p.locator(".swatches input");
  await undo.click();
  assert.equal(await color.inputValue(), "#00ff1e");
  await p.getByRole("button", { name: "Red LED" }).click();
  const red = await save("red");
  assert.match(
    new TextDecoder().decode(red["Assembly.txt"]),
    /Kingbright APT1608SURCK LED \(red\)/,
  );
  assert.deepEqual(red["Front cover.stl"], original["Front cover.stl"]);
  await p.getByRole("button", { name: "Rose LED" }).click();
  await saveProjection("Rose");
  await p.getByRole("button", { name: "White LED", exact: true }).click();
  // Reproduce the screenshot and the 32 cm setting using actual slider events.
  const scale = p.locator("aside [data-slot=slider]", {
    has: p.getByRole("slider", { name: "Image scale" }),
  });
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
  assert.doesNotMatch(await p.locator(".measure").innerText(), /match/);
  assert.ok(await p.getByText("Download STL files").isDisabled());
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
  const small = await save("32cm", true);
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
  await p.getByRole("button", { name: "Undo" }).click();
  // These are the parts that were saved above.
  await p.getByText("Downloaded").waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "32");
  await p.keyboard.press("Control+Shift+z");
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "90");
  assert.ok(await p.getByRole("button", { name: "Redo" }).isDisabled());
  // Undo straight after a change, before it has settled. Redo must restore it.
  const aqua = p.getByRole("button", { name: "Aqua LED" });
  await aqua.evaluate((swatch) => {
    swatch.click();
    setTimeout(() => document.querySelector("[aria-label=Undo]").click(), 60);
  });
  await p.waitForTimeout(400);
  assert.equal(await aqua.getAttribute("aria-pressed"), "false");
  await p.getByRole("button", { name: "Redo" }).click();
  assert.equal(await aqua.getAttribute("aria-pressed"), "true");
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "90");
  // Edit before an undone design has been checked again. The next undo must
  // return to that design, not to the one that was undone.
  await p.evaluate(() => {
    window.pauseGeneration = true;
  });
  await p.getByRole("button", { name: "Undo" }).click();
  await p.waitForFunction(() => !!window.resumeGeneration);
  await p.evaluate(() => {
    window.pauseGeneration = false;
    delete window.resumeGeneration;
  });
  await diameter.press("ArrowRight");
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "33");
  await p.waitForTimeout(400);
  await p.getByRole("button", { name: "Undo" }).click();
  // These are the parts that were saved above.
  await p.getByText("Downloaded").waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "32");
  // Undo while an edit is still being checked. Redo must bring the edit back.
  await diameter.press("ArrowRight");
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "32");
  await p.getByRole("button", { name: "Redo" }).click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "33");
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "33");
  await p.getByTitle("Reset settings").click();
  assert.ok(await p.getByTitle("Reset settings").isDisabled());
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "73");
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
  await p.getByText("Closest real LED: Aqua").waitFor();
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
  assert.equal(
    await p.locator(".source b").innerText(),
    "Three-sword swordsman",
  );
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
  assert.equal(
    await p.locator(".source b").innerText(),
    "Three-sword swordsman",
  );
  const dimensions = p.locator(".boxDimensions");
  assert.equal(await dimensions.count(), 0);
  await p.getByText("3D model").click();
  const checkDimensions = async () => {
    const size = new TextDecoder()
      .decode(original["Assembly.txt"])
      .match(/120 × 120 × [\d.]+ mm/)[0];
    assert.ok((await dimensions.innerText()).includes(size));
    const badge = await dimensions.boundingBox();
    if (p.viewportSize().width <= 740) {
      const tabs = await p.locator(".tabs").boundingBox();
      const zoom = await p.locator(".tools").boundingBox();
      assert.ok(badge.y >= tabs.y + tabs.height);
      assert.ok(badge.x >= 0 && badge.x + badge.width <= zoom.x);
      return;
    }
    const button = await p.locator(".expand").boundingBox();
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
  assert.equal(
    await p.locator(".source b").innerText(),
    "Three-sword swordsman",
  );
  await p.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(
    await p.locator(".source b").innerText(),
    "Three-sword swordsman",
  );
  assert.equal(
    await p.getByText("3D model").getAttribute("aria-pressed"),
    "true",
  );
  await p.getByRole("button", { name: "Assembly guide" }).click();
  const guideDialog = p.getByRole("dialog", { name: "Assembly guide" });
  for (const title of ["What you need", "Join the sides", "Take a side off"])
    await guideDialog.getByRole("heading", { name: title }).waitFor();
  assert.doesNotMatch(await guideDialog.innerText(), /##|undefined|NaN/);
  assert.ok((await guideDialog.locator("ol > li").count()) > 40);
  await p.screenshot({ path: join(dir, "guide.png") });
  await guideDialog.getByRole("button", { name: "Close" }).click();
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
  // An added image has no front picture.
  assert.equal(await frontPicture.count(), 0);
  assert.deepEqual(updated["Front cover.stl"], plainFront["Front cover.stl"]);
  assert.notDeepEqual(original["Right.stl"], updated["Right.stl"]);
  const reloaded = partNames.map(
    (name) =>
      new Mesh(
        new STLLoader().parse(new Uint8Array(updated[name + ".stl"]).buffer),
      ),
  );
  const guide = new TextDecoder().decode(updated["Assembly.txt"]);
  const height = Number(guide.match(/LED center (\d+) mm/)[1]);
  const corner = guide.match(
    /use the ((?:bottom|top) (?:left|right)) corner/,
  )[1];
  assert.ok(height >= 60 && height <= 90);
  // The editor names the same corner, and says whether the arm shows.
  await p
    .getByText(
      new RegExp(
        `in the ${corner} corner, where the picture is darkest\\. (Its shadow stays hidden|About \\d+% of its thin shadow shows)`,
      ),
    )
    .waitFor();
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
    assembly(reloaded, height, false, corner),
    height,
    730,
    HD,
  );
  const expected = shade(penumbra(simulated, height, 730), height, 730);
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
  await p.getByRole("button", { name: "Edit crop" }).click();
  await p.getByText("Reset crop").click();
  await generate.click();
  await verified.waitFor();
  const diameterBar = p.locator("aside [data-slot=slider]", {
    has: p.getByRole("slider", { name: "Shadow width" }),
  });
  // The preview and the export bar stay in view, so aim between them.
  const center = (el) => el.scrollIntoView({ block: "center" });
  await diameterBar.evaluate(center);
  const bounds = await diameterBar.boundingBox();
  await p.mouse.click(
    bounds.x + (bounds.width * (48 - 32)) / (90 - 32),
    bounds.y + bounds.height / 2,
  );
  await verified.waitFor();
  assert.equal(await diameter.getAttribute("aria-valuenow"), "48");
  await scale.evaluate(center);
  const smallBar = await scale.boundingBox();
  await p.mouse.click(
    smallBar.x + (smallBar.width * (49 - 20)) / 280,
    smallBar.y + smallBar.height / 2,
  );
  await verified.waitFor();
  assert.ok(Number(await diameter.getAttribute("aria-valuemin")) > 32);
  await scale.locator("[role=slider]").press("Home");
  await p.getByText(/Kept the last valid design/).waitFor();
  assert.equal(
    await scale.locator("[role=slider]").getAttribute("aria-valuenow"),
    "49",
  );
  await p.getByLabel("Dismiss message").click();
  const lastValid = await save("before-rejection");
  const beforeMask = await p
    .locator(".wall canvas")
    .evaluate((el) => el.toDataURL().slice(-1200));
  // Inverting a silhouette would leave no shadow, so it is not offered.
  assert.ok(
    await p.getByRole("switch", { name: "Invert shadow" }).isDisabled(),
  );
  await p.getByText("Downloaded").waitFor();
  await scale.locator("[role=slider]").press("Home");
  await p.getByText(/Kept the last valid design/).waitFor();
  await p.getByText("Last valid design is ready").waitFor();
  assert.equal(await p.getByText("Downloaded").count(), 0);
  assert.equal(await p.getByText("Download STL files").isEnabled(), true);
  assert.equal(
    await p
      .locator(".wall canvas")
      .evaluate((el) => el.toDataURL().slice(-1200)),
    beforeMask,
  );
  const after = await save("after-rejection");
  assert.deepEqual(after, lastValid);
  // Undo to a step that was never checked and cannot be made. Undo goes on to
  // the step before it, and redo leads back through the valid ones.
  await p.getByRole("button", { name: "Blue LED" }).click();
  await scale.locator("[role=slider]").evaluate(async (thumb) => {
    for (const type of ["keydown", "keyup"])
      thumb.dispatchEvent(
        new KeyboardEvent(type, { key: "Home", bubbles: true }),
      );
    await new Promise((done) => setTimeout(done, 20));
    document.querySelector('[title="Reset settings"]').click();
  });
  const between = await diameter.getAttribute("aria-valuenow");
  await verified.waitFor();
  await diameter.press("ArrowLeft");
  await verified.waitFor();
  const last = await diameter.getAttribute("aria-valuenow");
  assert.notEqual(last, between);
  await p.getByRole("button", { name: "Red LED" }).click();
  await p.getByRole("button", { name: "Blue LED" }).click();
  await p.getByRole("button", { name: "Undo" }).click();
  await p.getByRole("button", { name: "Undo" }).click();
  await verified.waitFor();
  await p.evaluate(async () => {
    for (let i = 0; i < 2; i++) {
      document.querySelector("[aria-label=Undo]").click();
      await new Promise((done) => setTimeout(done, 20));
    }
  });
  await p.waitForFunction(
    () =>
      document
        .querySelector('aside [role=slider][aria-label="Shadow width"]')
        .getAttribute("aria-valuenow") === "48",
  );
  await verified.waitFor();
  assert.equal(await p.getByText(/Kept the last valid design/).count(), 0);
  assert.equal(
    await scale.locator("[role=slider]").getAttribute("aria-valuenow"),
    "49",
  );
  assert.equal(
    await p
      .getByRole("button", { name: "Blue LED" })
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.getByRole("button", { name: "Redo" }).click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), between);
  await verified.waitFor();
  await p.getByRole("button", { name: "Redo" }).click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), last);
  await verified.waitFor();
  // A change that fails right after two undos. The design and light on screen
  // come back, and no step in between is lost.
  const redLight = p.getByRole("button", { name: "Red LED" });
  const isRed = () => redLight.getAttribute("aria-pressed");
  await redLight.click();
  await diameter.press("ArrowLeft");
  await verified.waitFor();
  const newest = await diameter.getAttribute("aria-valuenow");
  assert.notEqual(newest, last);
  await p.waitForTimeout(400);
  await scale.locator("[role=slider]").evaluate(async (thumb) => {
    for (let i = 0; i < 2; i++) {
      document.querySelector("[aria-label=Undo]").click();
      await new Promise((done) => setTimeout(done, 20));
    }
    for (const type of ["keydown", "keyup"])
      thumb.dispatchEvent(
        new KeyboardEvent(type, { key: "Home", bubbles: true }),
      );
  });
  await p.getByText(/Kept the last valid design/).waitFor();
  await p.waitForTimeout(400);
  assert.equal(await diameter.getAttribute("aria-valuenow"), newest);
  assert.equal(await isRed(), "true");
  assert.ok(await p.getByRole("button", { name: "Redo" }).isDisabled());
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), last);
  assert.equal(await isRed(), "true");
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), last);
  assert.equal(await isRed(), "false");
  await verified.waitFor();
  // More clicks while a failing change is being checked. Picking the color that
  // is already on changes nothing, and redo survives all of it.
  const quickly = (undos, ...actions) =>
    p.evaluate(
      async ([undos, actions]) => {
        const wait = () => new Promise((done) => setTimeout(done, 20));
        for (let i = 0; i < undos; i++) {
          document.querySelector("[aria-label=Undo]").click();
          await wait();
        }
        for (const [name, key] of actions) {
          const el = document.querySelector(
            key
              ? `aside [role=slider][aria-label="${name}"]`
              : `[aria-label="${name}"]`,
          );
          if (key)
            for (const type of ["keydown", "keyup"])
              el.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true }));
          else el.click();
          await wait();
        }
      },
      [undos, actions],
    );
  const rejected = async () => {
    await p.getByText(/Kept the last valid design/).waitFor();
    await p.waitForTimeout(400);
  };
  const redoButton = p.getByRole("button", { name: "Redo" });
  await quickly(
    0,
    ["Image scale", "Home"],
    ["Green LED"],
    ["Shadow width", "ArrowRight"],
  );
  await rejected();
  assert.equal(await diameter.getAttribute("aria-valuenow"), last);
  assert.equal(await isRed(), "false");
  await redoButton.click();
  assert.equal(await isRed(), "true");
  await redoButton.click();
  assert.equal(await diameter.getAttribute("aria-valuenow"), newest);
  await verified.waitFor();
  // Two changes after an undo that also changed the light. All of it returns.
  await quickly(2, ["Shadow width", "ArrowRight"], ["Image scale", "Home"]);
  await rejected();
  assert.equal(await diameter.getAttribute("aria-valuenow"), newest);
  assert.equal(await isRed(), "true");
  assert.ok(await redoButton.isDisabled());
  // A light picked meanwhile is a choice of its own, so it stays.
  await quickly(2, ["Aqua LED"], ["Image scale", "Home"]);
  await rejected();
  assert.equal(await diameter.getAttribute("aria-valuenow"), newest);
  assert.equal(await aqua.getAttribute("aria-pressed"), "true");
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await isRed(), "true");
  assert.equal(await diameter.getAttribute("aria-valuenow"), newest);
  // A square silhouette that runs off its edge fills the circle right away.
  await upload.setInputFiles("public/art/loki.png");
  await p.locator(".cropDialog output", { hasText: "100%" }).waitFor();
  await p.getByRole("button", { name: "Cancel", exact: true }).click();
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
  await p.getByRole("button", { name: "Edit crop" }).click();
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
