// Checks the editor while the picture or the front of a design loads slowly,
// hangs or never arrives.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const editor = server.resolvedUrls.local[0] + "editor";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const errors = [];
try {
  // Settings changed before the picture has loaded can be undone, both while
  // it loads and afterwards.
  const slow = await b.newPage({ viewport: { width: 1320, height: 850 } });
  slow.setDefaultTimeout(30000);
  slow.on("pageerror", (e) => errors.push(e.message));
  let arrive;
  const arrival = new Promise((done) => (arrive = done));
  await slow.route("**/art/*", async (route) => {
    await arrival;
    await route.continue();
  });
  await slow.goto(editor, { waitUntil: "commit" });
  const back = slow.getByRole("button", { name: "Undo" });
  const forward = slow.getByRole("button", { name: "Redo" });
  const blue = slow.getByRole("button", { name: "Blue LED" });
  const green = slow.getByRole("button", { name: "Green LED" });
  const breadth = slow.getByRole("slider", { name: "Shadow width" });
  const lit = (swatch) => swatch.getAttribute("aria-pressed");
  const initial = Number(await breadth.getAttribute("aria-valuenow"));
  const other = (await lit(blue)) === "true" ? green : blue;
  await other.click();
  assert.equal(await lit(other), "true");
  await back.click();
  assert.equal(await lit(other), "false");
  assert.ok(await back.isDisabled());
  await forward.click();
  assert.equal(await lit(other), "true");
  await breadth.press("ArrowLeft");
  arrive();
  await slow.getByText("Ready to download").waitFor();
  await slow.waitForTimeout(400);
  await back.click();
  assert.equal(await breadth.getAttribute("aria-valuenow"), `${initial}`);
  assert.equal(await lit(other), "true");
  await back.click();
  assert.equal(await lit(other), "false");
  await slow.getByText("Ready to download").waitFor();
  await slow.waitForTimeout(400);
  assert.ok(await back.isDisabled());
  await forward.click();
  await forward.click();
  assert.equal(await breadth.getAttribute("aria-valuenow"), `${initial - 1}`);
  await slow.getByText("Ready to download").waitFor();
  assert.ok(await forward.isDisabled());
  await slow.close();
  // Undo skips a step that cannot be made, also when the picture arrives while
  // undo stands on it, or after another picture was added.
  const own = async (page) => {
    await page
      .locator("input[type=file]:not([aria-label])")
      .setInputFiles("public/art/wolf.png");
    await page.getByText("Generate shadow").click();
    await page.getByText("Ready to download").waitFor();
    await page.waitForTimeout(400);
  };
  for (const replaced of [false, true]) {
    const late = await b.newPage({ viewport: { width: 1320, height: 850 } });
    late.setDefaultTimeout(30000);
    late.on("pageerror", (e) => errors.push(e.message));
    let release;
    const released = new Promise((done) => (release = done));
    await late.route("**/zoro.svg", async (route) => {
      await released;
      await route.continue();
    });
    await late.goto(editor, { waitUntil: "commit" });
    const size = late.getByRole("slider", { name: "Shadow width" });
    await size.press("ArrowLeft");
    const good = await size.getAttribute("aria-valuenow");
    await late.getByRole("slider", { name: "Image scale" }).press("Home");
    if (replaced) await own(late);
    else await late.getByRole("button", { name: "Reset settings" }).click();
    await late.getByRole("button", { name: "Undo" }).click();
    release();
    await late.getByText("Ready to download").waitFor();
    assert.equal(await size.getAttribute("aria-valuenow"), good);
    assert.equal(await late.getByText(/No visible shadow/).count(), 0);
    assert.ok(await late.getByRole("button", { name: "Undo" }).isEnabled());
    await late.close();
  }
  // The picture of the design never loads. Undo from an added picture says so
  // and stays with the added one.
  const never = await b.newPage({ viewport: { width: 1320, height: 850 } });
  never.setDefaultTimeout(30000);
  never.on("pageerror", (e) => errors.push(e.message));
  await never.route("**/zoro.svg", (route) => route.abort());
  await never.goto(editor);
  const unloaded = never.locator(".notice", { hasText: "did not load" });
  await unloaded.waitFor();
  await own(never);
  for (let i = 0; i < 2; i++) {
    await never.getByRole("button", { name: "Undo" }).click();
    await never.getByText(/did not load.* Kept the last valid/).waitFor();
    await never.getByText("wolf.png").first().waitFor();
    await never.getByLabel("Dismiss message").click();
    await never.getByText("Ready to download").waitFor();
    assert.ok(await never.getByText("Download STL files").isEnabled());
  }
  await never.close();
  // A request that hangs counts as failed after a while. When the picture does
  // arrive later, the next undo shows it. The wait is shortened here.
  const hung = await b.newPage({ viewport: { width: 1320, height: 850 } });
  hung.setDefaultTimeout(30000);
  hung.on("pageerror", (e) => errors.push(e.message));
  const impatient = () => {
    const wait = window.setTimeout;
    window.setTimeout = (f, ms, ...rest) =>
      wait(f, ms >= 20000 ? ms / 10 : ms, ...rest);
  };
  await hung.addInitScript(impatient);
  let resume;
  const resumed = new Promise((done) => (resume = done));
  await hung.route("**/zoro.svg", async (route) => {
    await resumed;
    await route.continue();
  });
  await hung.goto(editor, { waitUntil: "commit" });
  await hung.locator(".notice", { hasText: "did not load" }).waitFor();
  await own(hung);
  await hung.getByRole("button", { name: "Undo" }).click();
  await hung.getByText(/did not load.* Kept the last valid/).waitFor();
  assert.ok(await hung.getByText("Download STL files").isEnabled());
  resume();
  await hung.getByLabel("Dismiss message").click();
  await hung.getByRole("button", { name: "Undo" }).click();
  await hung.getByRole("img", { name: "Shadow of Three-sword" }).waitFor();
  await hung.getByText("Ready to download").waitFor();
  await hung.close();
  // The crop dialog does not wait for ever either, and goes on once the picture
  // arrives.
  const cropping = await b.newPage({ viewport: { width: 1320, height: 850 } });
  cropping.setDefaultTimeout(30000);
  cropping.on("pageerror", (e) => errors.push(e.message));
  await cropping.addInitScript(impatient);
  let deliver;
  const delivered = new Promise((done) => (deliver = done));
  await cropping.route("**/art/wolf.png", async (route) => {
    await delivered;
    await route.continue();
  });
  let analyze;
  const analyzed = new Promise((done) => (analyze = done));
  await cropping.route("**/models/*", async (route) => {
    await analyzed;
    await route.continue();
  });
  await cropping.goto(editor + "?design=wolf", { waitUntil: "commit" });
  await cropping.getByRole("button", { name: "Edit crop" }).click();
  const crop = cropping.locator(".cropDialog");
  const lost = crop.getByText(/picture of this design did not load/);
  await lost.waitFor();
  const generate = crop.getByRole("button", { name: "Generate shadow" });
  assert.ok(await generate.isDisabled());
  deliver();
  // The message goes as soon as the picture is here, before it is analyzed.
  await crop.getByText("Analyzing image…").first().waitFor();
  assert.equal(await lost.count(), 0);
  assert.ok(await generate.isDisabled());
  analyze();
  await crop.locator(".cropDone:enabled").waitFor();
  assert.equal(await lost.count(), 0);
  // A preview that cannot even start says so, and the next change tries again.
  await cropping.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      if (!args[0]?.previewOnly) return send.apply(this, args);
      Worker.prototype.postMessage = send;
      throw new Error("cannot start");
    };
  });
  const scale = crop.getByRole("slider", { name: "Image scale" });
  await scale.press("ArrowRight");
  const unable = crop.getByText(/Could not create a preview/);
  await unable.first().waitFor();
  assert.ok(await generate.isDisabled());
  await scale.press("ArrowLeft");
  await crop.locator(".cropDone:enabled").waitFor();
  assert.equal(await unable.count(), 0);
  await generate.click();
  await cropping.getByText("Ready to download").waitFor();
  await cropping.close();
  // The editor itself hangs. The page says so and takes another picture, which
  // opens the editor once it has arrived.
  const outside = await b.newPage({ viewport: { width: 1320, height: 850 } });
  outside.setDefaultTimeout(30000);
  outside.on("pageerror", (e) => errors.push(e.message));
  await outside.addInitScript(impatient);
  let ship;
  const shipped = new Promise((done) => (ship = done));
  await outside.route(/assets\/EditorPage.*\.js$/, async (route) => {
    await shipped;
    await route.continue();
  });
  const catalog = server.resolvedUrls.local[0] + "catalog";
  await outside.goto(catalog);
  const choose = outside.getByRole("button", { name: "Choose a picture" });
  await outside.waitForFunction(() =>
    Object.keys(document.querySelector("main button") ?? {}).some((key) =>
      key.startsWith("__react"),
    ),
  );
  const file = outside.locator("input[type=file]");
  await file.setInputFiles("public/art/wolf.png");
  await outside.getByText("Opening the editor…").waitFor();
  assert.ok(await choose.isDisabled());
  await outside.getByText(/The editor did not load/).waitFor();
  assert.ok(await choose.isEnabled());
  const received = outside.waitForResponse(/assets\/EditorPage.*\.js$/);
  ship();
  await (await received).finished();
  await outside.waitForTimeout(1000);
  assert.equal(new URL(outside.url()).pathname, "/catalog");
  await file.setInputFiles("public/art/lion.png");
  await outside.locator(".cropDialog").waitFor();
  assert.equal(new URL(outside.url()).pathname, "/editor");
  await outside.close();
  // The same for a link to the editor and for a direct visit.
  for (const direct of [false, true]) {
    const entry = await b.newPage({ viewport: { width: 1320, height: 850 } });
    entry.setDefaultTimeout(30000);
    entry.on("pageerror", (e) => errors.push(e.message));
    await entry.addInitScript(impatient);
    let blocked = true;
    await entry.route(/assets\/EditorPage.*\.js$/, (route) =>
      blocked ? undefined : route.continue(),
    );
    await entry.goto(direct ? editor : catalog);
    if (!direct) {
      await entry.waitForFunction(() =>
        Object.keys(document.querySelector("main button") ?? {}).some((key) =>
          key.startsWith("__react"),
        ),
      );
      await entry.getByRole("link", { name: "Open editor" }).first().click();
    }
    await entry.getByText("Preparing the workspace…").waitFor();
    await entry.getByText("The editor did not load").waitFor();
    assert.equal(new URL(entry.url()).pathname, "/editor");
    blocked = false;
    await entry.unrouteAll();
    await entry.getByRole("button", { name: "Reload" }).click();
    await entry.getByText("Ready to download").waitFor();
    await entry.close();
  }
  // The same for the front picture: a plain front can be used, "Try again"
  // sends a new request, and a late answer to the first one is used.
  const bare = await b.newPage({ viewport: { width: 1320, height: 850 } });
  bare.setDefaultTimeout(30000);
  bare.on("pageerror", (e) => errors.push(e.message));
  await bare.addInitScript(impatient);
  const stl = bare.getByText("Download STL files");
  const noFront = bare.getByText("The front picture did not load.");
  const front = bare.locator(".cover img.glow");
  for (const answered of ["retry", "first"]) {
    await bare.unrouteAll();
    let asked = 0;
    let proceed;
    const proceeded = new Promise((done) => (proceed = done));
    await bare.route(/assets\/wolf-.*\.js$/, async (route) => {
      await proceeded;
      // The page may have moved on by now.
      await route.continue().catch(() => {});
    });
    await bare.route(/assets\/wolf-.*\.ts$/, (route) => {
      asked++;
      return answered === "retry" ? route.continue() : undefined;
    });
    await bare.goto(editor + "?design=wolf", { waitUntil: "commit" });
    await noFront.waitFor();
    assert.ok(await stl.isDisabled());
    if (answered === "retry") {
      await bare.getByRole("button", { name: "Use a plain front" }).click();
      await bare.getByText("Ready to download").waitFor();
      assert.ok(await stl.isEnabled());
      await bare.getByRole("switch", { name: "Front picture" }).click();
    } else {
      await bare.getByRole("button", { name: "Try again" }).click();
      await bare.getByText("Fitting front cover…").first().waitFor();
      await noFront.waitFor();
      proceed();
    }
    await front.waitFor();
    await bare.getByText("Ready to download").waitFor();
    assert.equal(asked, 1);
    proceed();
  }
  await bare.close();
  assert.deepEqual(errors, []);
  console.log("Slow and lost pictures are handled.");
} finally {
  await b.close();
  await server.close();
}
