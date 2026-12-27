// Checks how the editor recovers from failed checks and lost pictures, and what
// it keeps: undo steps, unsaved work and the angle of the 3D model.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { preview } from "vite";
const dir = await mkdtemp(join(tmpdir(), "castshade-"));
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const editor = server.resolvedUrls.local[0] + "editor";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const errors = [];
try {
  // Whether leaving the page would bring up the browser's question. The page
  // learns of a change a moment after it is drawn.
  const asks = async (page, expected) => {
    let answer;
    for (let i = 0; i < 20; i++) {
      answer = await page.evaluate(() => {
        const e = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      });
      if (answer === expected) return;
      await page.waitForTimeout(50);
    }
    assert.equal(answer, expected, "question before leaving");
  };
  // The very first check fails, then the light changes and undo takes it back.
  // The reason stays on screen, since the same shape is not checked again.
  const early = await b.newPage({ viewport: { width: 1320, height: 850 } });
  early.setDefaultTimeout(30000);
  early.on("pageerror", (e) => errors.push(e.message));
  await early.addInitScript(() => {
    window.dropped = 0;
    window.hold = true;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      if (window.hold && args[0]?.diameter) window.dropped++;
      else send.apply(this, args);
    };
  });
  await early.goto(editor);
  await early.waitForFunction(() => window.dropped > 0);
  await early.evaluate(() => (window.hold = false));
  await early.getByRole("slider", { name: "Image scale" }).press("Home");
  const reason = early.getByText(/No visible shadow/);
  await reason.first().waitFor();
  await early.getByRole("button", { name: "Blue LED" }).click();
  await early.getByRole("button", { name: "Undo" }).click();
  await early.waitForTimeout(600);
  assert.ok(await reason.count());
  assert.equal(await early.getByText("Checking projection…").count(), 0);
  // Undo once more returns to the first design. An unchanged crop then adds no
  // step and keeps redo.
  await early.getByRole("button", { name: "Undo" }).click();
  await early.getByText("Ready to download").waitFor();
  const width = early.getByRole("slider", { name: "Shadow width" });
  await width.press("ArrowLeft");
  await early.getByText("Ready to download").waitFor();
  await early.waitForTimeout(400);
  await early.getByRole("button", { name: "Undo" }).click();
  await early.getByText("Ready to download").waitFor();
  await early.getByRole("button", { name: "3D model" }).click();
  await early.getByRole("button", { name: "Edit crop" }).click();
  // Clicking the active mode keeps the settings, and a paste is ignored here.
  const cutoff = early.locator(
    ".cropDialog [role=slider][aria-label=Threshold]",
  );
  const crop = early.locator(".cropDialog");
  const contrast = crop.getByRole("button", { name: "Contrast", exact: true });
  await crop.getByText("Reset crop").waitFor();
  await early.waitForFunction(
    () => !document.querySelector(".cropDone").disabled,
  );
  const kept = Number(await cutoff.getAttribute("aria-valuenow"));
  await cutoff.press("ArrowRight");
  await contrast.click();
  assert.equal(await cutoff.getAttribute("aria-valuenow"), String(kept + 1));
  await cutoff.press("ArrowLeft");
  await early.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "other.png", { type: "image/png" }));
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data }));
  });
  assert.equal(await cutoff.getAttribute("aria-valuenow"), String(kept));
  // Arrow keys say where the image is, and leaving with a new crop asks.
  const stage = crop.getByRole("application", { name: "Image position" });
  const spoken = crop.getByText(/^Image \d+% (left|right), \d+% (up|down)/);
  assert.equal(await spoken.count(), 0);
  await asks(early, false);
  await stage.press("ArrowRight");
  await spoken.waitFor();
  await asks(early, true);
  await stage.press("ArrowLeft");
  await asks(early, false);
  await crop.getByText("Generate shadow").click();
  await crop.waitFor({ state: "detached" });
  // The view stays as it was.
  assert.equal(
    await early
      .getByRole("button", { name: "3D model" })
      .getAttribute("aria-pressed"),
    "true",
  );
  await early.waitForTimeout(400);
  assert.ok(await early.getByRole("button", { name: "Undo" }).isDisabled());
  assert.ok(await early.getByRole("button", { name: "Redo" }).isEnabled());
  await early.close();
  // The starting design itself fails its first check. Reset checks it again,
  // even though only the light had changed.
  const failed = await b.newPage({ viewport: { width: 1320, height: 850 } });
  failed.setDefaultTimeout(30000);
  failed.on("pageerror", (e) => errors.push(e.message));
  await failed.addInitScript(() => {
    let first = true;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      if (first && args[0]?.diameter) {
        first = false;
        args[0].pixels.fill(255);
      }
      send.apply(this, args);
    };
  });
  await failed.goto(editor);
  await failed
    .getByText(/No visible shadow/)
    .first()
    .waitFor();
  await failed.getByRole("button", { name: "Blue LED" }).click();
  await failed.getByTitle("Reset settings").click();
  await failed.getByText("Ready to download").waitFor();
  await failed.close();
  // A lost picture can be loaded again, by the button or by the next edit, and
  // the design needs no other change after a failed first check.
  const lost = await b.newPage({ viewport: { width: 1320, height: 850 } });
  lost.setDefaultTimeout(30000);
  lost.on("pageerror", (e) => errors.push(e.message));
  let blocked = 0;
  await lost.route("**/zoro.svg", (route) =>
    blocked++ < 2 ? route.abort() : route.continue(),
  );
  await lost.addInitScript(() => {
    let first = true;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      if (first && args[0]?.diameter) {
        first = false;
        args[0].pixels.fill(255);
      }
      send.apply(this, args);
    };
  });
  await lost.goto(editor);
  const gone = lost.locator(".notice", { hasText: "did not load" });
  await gone.waitFor();
  await lost.getByRole("slider", { name: "Shadow width" }).press("ArrowLeft");
  await lost.waitForFunction(() => !document.querySelector(".lampLoading"));
  await gone.waitFor();
  assert.equal(blocked, 2);
  await lost.screenshot({ path: join(dir, "lost-picture.png") });
  await gone.getByRole("button", { name: "Try again" }).click();
  const refused = lost.locator(".notice", { hasText: "No visible shadow" });
  await refused.getByRole("button", { name: "Try again" }).click();
  await lost.getByText("Ready to download").waitFor();
  await lost.waitForFunction(
    () => document.querySelector(".source img").naturalWidth > 0,
  );
  // The guide is open, so a file dragged over the page is not invited.
  const drag = () =>
    lost.evaluate(async () => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(["x"], "a.png", { type: "image/png" }));
      document
        .querySelector(".app")
        .dispatchEvent(
          new DragEvent("dragover", { bubbles: true, dataTransfer }),
        );
      await new Promise((done) => setTimeout(done, 50));
      return !!document.querySelector(".dropHint");
    });
  await lost.evaluate(() => document.querySelector(".guide").showModal());
  assert.equal(await drag(), false);
  await lost.evaluate(() => document.querySelector(".guide").close());
  assert.equal(await drag(), true);
  await lost.getByRole("img", { name: "Shadow of Three-sword" }).waitFor();
  // A downloaded lamp may be left without a question, until the next change.
  const wide = lost.getByRole("slider", { name: "Shadow width" });
  await wide.press("ArrowLeft");
  await lost.getByText("Ready to download").waitFor();
  await asks(lost, true);
  await lost.getByText("Download STL files").click();
  await lost.getByText("Downloaded").waitFor();
  await asks(lost, false);
  await wide.press("ArrowLeft");
  await asks(lost, true);
  await lost.getByText("Ready to download").waitFor();
  // Undone, the lamp is the downloaded one again.
  await lost.getByRole("button", { name: "Undo" }).click();
  await lost.getByText("Downloaded").waitFor();
  await asks(lost, false);
  await lost.getByRole("button", { name: "Redo" }).click();
  await lost.getByText("Ready to download").waitFor();
  await lost.getByRole("heading", { name: "Shadow", exact: true }).waitFor();
  // The model turns with the arrow keys, and zooming keeps its angle.
  await lost.getByRole("button", { name: "3D model" }).click();
  const solidModel = lost.getByRole("application", { name: /3D model/ });
  await solidModel.locator("canvas").waitFor();
  const look = async () => {
    await lost.getByTitle("Fit to view").click();
    await lost.mouse.move(5, 5);
    await lost.waitForTimeout(400);
    return (await solidModel.screenshot()).toString("base64");
  };
  const start = await look();
  await solidModel.focus();
  for (let i = 0; i < 4; i++) await lost.keyboard.press("ArrowRight");
  const turned = await look();
  assert.ok(turned !== start, "the arrow keys should turn the model");
  await lost.getByRole("button", { name: "Zoom in" }).click();
  await lost.waitForTimeout(400);
  assert.ok((await look()) === turned, "zooming should keep the angle");
  // A new crop of the same picture keeps the view too.
  const recrop = lost.locator(".cropDialog");
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await recrop.getByRole("application").press("ArrowRight");
  await recrop.getByRole("button", { name: "Generate shadow" }).click();
  await recrop.waitFor({ state: "detached" });
  await lost.getByText("Ready to download").waitFor();
  assert.ok(await solidModel.isVisible());
  // The Paste button passes over pictures it cannot read or use. One that
  // arrives late does not replace an open crop.
  await lost.evaluate(async () => {
    const blob = await (await fetch("/art/wolf.png")).blob();
    navigator.clipboard.read = async () => {
      await window.hold;
      return [
        {
          types: [
            "text/plain",
            "image/svg+xml",
            "image/gif",
            "image/webp",
            "image/png",
          ],
          getType: async (type) => {
            if (type === "image/svg+xml") throw new Error("unreadable");
            if (type === "image/gif") return new Blob(["not a picture"]);
            return type === "image/webp" ? new Blob([]) : blob;
          },
        },
      ];
    };
  });
  const pasteButton = lost.getByRole("button", { name: /^Paste/ });
  await pasteButton.click();
  await recrop.waitFor();
  assert.equal(await recrop.getByText("Cannot read this image").count(), 0);
  // Each mode keeps its own settings, so that the two can be compared.
  const mode = (name) => recrop.getByRole("button", { name, exact: true });
  await mode("Subject").waitFor();
  await mode("Contrast").click();
  const level = recrop.getByRole("slider", { name: "Threshold" });
  const suggested = Number(await level.getAttribute("aria-valuenow"));
  for (let i = 0; i < 3; i++) await level.press("ArrowRight");
  await mode("Subject").click();
  assert.equal(await mode("Subject").getAttribute("aria-pressed"), "true");
  await mode("Contrast").click();
  assert.equal(await level.getAttribute("aria-valuenow"), `${suggested + 3}`);
  await recrop.getByText("Reset crop").click();
  await mode("Subject").click();
  await mode("Contrast").click();
  assert.equal(await level.getAttribute("aria-valuenow"), `${suggested}`);
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  await lost.evaluate(() => {
    window.hold = new Promise((done) => (window.go = done));
  });
  await pasteButton.click();
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await recrop.getByRole("application").press("ArrowRight");
  await lost.evaluate(() => window.go());
  await lost.waitForTimeout(300);
  assert.equal(await recrop.getByText(/^Image \d+%/).count(), 1);
  await lost
    .getByRole("dialog", { name: "Preview your shadow", exact: true })
    .waitFor();
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  // Nor does it open one after another was closed in the meantime.
  await lost.evaluate(() => {
    window.hold = new Promise((done) => (window.go = done));
  });
  await pasteButton.click();
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  await lost.evaluate(() => window.go());
  await lost.waitForTimeout(500);
  assert.equal(await recrop.count(), 0);
  // The assembly guide makes a slow paste out of date as well.
  const guide = lost.getByRole("dialog", { name: "Assembly guide" });
  const readGuide = async () => {
    await lost.getByRole("button", { name: "Assembly guide" }).first().click();
    await guide.getByRole("button", { name: "Close" }).click();
  };
  await lost.evaluate(() => {
    window.hold = new Promise((done) => (window.go = done));
  });
  await pasteButton.click();
  await readGuide();
  await lost.evaluate(() => window.go());
  await lost.waitForTimeout(500);
  assert.equal(await recrop.count(), 0);
  // An empty clipboard is explained, unless the answer comes too late.
  const empty = lost.getByText("Copy an image first");
  await lost.evaluate(() => {
    navigator.clipboard.read = async () => {
      await window.hold;
      return [];
    };
  });
  await pasteButton.click();
  await empty.waitFor();
  await lost.getByRole("button", { name: "Dismiss", exact: true }).click();
  await lost.evaluate(() => {
    window.hold = new Promise((done) => (window.go = done));
  });
  await pasteButton.click();
  await readGuide();
  await lost.evaluate(() => window.go());
  await lost.waitForTimeout(500);
  assert.equal(await empty.count(), 0);
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  // Both sides of the background switch keep their settings, also after the
  // dialog was closed. Reset crop forgets them all.
  await lost.locator("input[type=file]:not([aria-label])").setInputFiles({
    name: "logo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#ffc330"/><circle cx="50" cy="50" r="30" fill="#371125"/></svg>',
    ),
  });
  const background = recrop.getByRole("switch", { name: "Remove background" });
  const now = async () => [
    await mode("Contrast").getAttribute("aria-pressed"),
    Number(await level.getAttribute("aria-valuenow")),
  ];
  await background.click();
  await mode("Contrast").click();
  const [, clear] = await now();
  await level.press("ArrowRight");
  await background.click();
  await mode("Contrast").click();
  const [, plain] = await now();
  for (let i = 0; i < 2; i++) await level.press("ArrowLeft");
  await background.click();
  assert.deepEqual(await now(), ["true", clear + 1]);
  await mode("Silhouette").click();
  await recrop.getByRole("button", { name: "Generate shadow" }).click();
  await recrop.waitFor({ state: "detached" });
  await lost.getByText("Ready to download").waitFor();
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await mode("Contrast").click();
  assert.deepEqual(await now(), ["true", clear + 1]);
  await background.click();
  assert.deepEqual(await now(), ["true", plain - 2]);
  // Undo also takes back what the dialog remembers.
  await level.press("ArrowLeft");
  await recrop.getByRole("button", { name: "Generate shadow" }).click();
  await recrop.waitFor({ state: "detached" });
  await lost.getByText("Ready to download").waitFor();
  await lost.getByRole("button", { name: "Undo" }).click();
  await lost.getByRole("button", { name: "Edit crop" }).click();
  assert.equal(await background.getAttribute("aria-checked"), "true");
  await background.click();
  assert.deepEqual(await now(), ["true", plain - 2]);
  await background.click();
  await recrop.getByText("Reset crop").click();
  await background.click();
  await mode("Contrast").click();
  assert.deepEqual(await now(), ["true", plain]);
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  // The silhouette of this picture covers all the light, so the dialog opens in
  // Contrast. Reset crop finds its way back there. The broken file is skipped.
  await lost.evaluate(() => {
    const data = new DataTransfer();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M26 0H74L100 26V74L74 100H26L0 74V26Z"/><circle cx="50" cy="50" r="32" fill="#fff"/><path d="M45 15h10v70h-10z"/></svg>`;
    data.items.add(new File(["x"], "broken.png", { type: "image/png" }));
    data.items.add(new File([svg], "plate.svg", { type: "image/svg+xml" }));
    document
      .querySelector(".app")
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: data, bubbles: true }),
      );
  });
  const contrastWorks = async () => {
    await lost.waitForFunction(() => {
      const buttons = [
        ...document.querySelectorAll(".cropDialog .modes button"),
      ];
      return (
        buttons.length === 2 &&
        buttons[1].ariaPressed === "true" &&
        !document.querySelector(".cropDone").disabled
      );
    });
  };
  await contrastWorks();
  await mode("Silhouette").click();
  await recrop.getByRole("alert").waitFor();
  await recrop.getByText("Reset crop").click();
  await contrastWorks();
  await recrop.getByRole("button", { name: "Generate shadow" }).click();
  await recrop.waitFor({ state: "detached" });
  await lost.getByText("Ready to download").waitFor();
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await recrop.getByRole("application").press("ArrowRight");
  await recrop.getByText("Reset crop").click();
  await contrastWorks();
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  // A mode picked by hand is not switched back, even before its check is done.
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await mode("Contrast").waitFor();
  await recrop.evaluate((el) => {
    const press = (name) =>
      [...el.querySelectorAll("button")]
        .find((b) => b.textContent.trim() === name)
        .click();
    press("Reset crop");
    return new Promise((done) =>
      requestAnimationFrame(() => {
        press("Contrast");
        requestAnimationFrame(() => {
          press("Silhouette");
          done();
        });
      }),
    );
  });
  await recrop.getByRole("alert").waitFor();
  assert.equal(await mode("Silhouette").getAttribute("aria-pressed"), "true");
  // Nor when it was the suggested one already.
  await mode("Contrast").click();
  await contrastWorks();
  await recrop.evaluate((el) => {
    const find = (name) =>
      [...el.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === name,
      );
    find("Reset crop").click();
    return new Promise((done) =>
      requestAnimationFrame(() => {
        find("Silhouette").click();
        done();
      }),
    );
  });
  await recrop.getByRole("alert").waitFor();
  assert.equal(await mode("Silhouette").getAttribute("aria-pressed"), "true");
  // Reset in the editor also clears what the dialog remembers for a mode that
  // is not in use.
  await mode("Contrast").click();
  await recrop.getByText("Reset crop").click();
  await contrastWorks();
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  const resetAll = lost
    .locator(".history")
    .getByRole("button", { name: /^Reset/ });
  await lost.locator("input[type=file]:not([aria-label])").setInputFiles({
    name: "ring.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="27" fill="#fff"/><path d="M46 20h8v60h-8z"/></svg>',
    ),
  });
  await mode("Silhouette").waitFor();
  await mode("Contrast").click();
  const [, first] = await now();
  // The threshold of the swordsman that the editor opened with is no default here.
  const usual = 75;
  assert.notEqual(first, usual);
  const way = usual > first ? "ArrowRight" : "ArrowLeft";
  for (let i = 0; i < Math.abs(usual - first); i++) await level.press(way);
  assert.deepEqual(await now(), ["true", usual]);
  await mode("Silhouette").click();
  await recrop.getByRole("button", { name: "Generate shadow" }).click();
  await recrop.waitFor({ state: "detached" });
  await lost.getByText("Ready to download").waitFor();
  assert.ok(await resetAll.isEnabled());
  await resetAll.click();
  await lost.waitForFunction(
    () =>
      [...document.querySelectorAll(".history button")].at(-1).disabled ===
      true,
  );
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await mode("Contrast").click();
  assert.deepEqual(await now(), ["true", first]);
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  // The same for the mode on the other side of the background switch.
  await lost.locator("input[type=file]:not([aria-label])").setInputFiles({
    name: "logo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#ffc330"/><circle cx="50" cy="50" r="30" fill="#371125"/></svg>',
    ),
  });
  const applied = async () => {
    await recrop.getByRole("button", { name: "Generate shadow" }).click();
    await recrop.waitFor({ state: "detached" });
    await lost.getByText("Ready to download").waitFor();
  };
  await background.click();
  await background.click();
  await applied();
  assert.ok(await resetAll.isDisabled());
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await background.click();
  await mode("Contrast").click();
  await background.click();
  await applied();
  await resetAll.click();
  await lost.getByRole("button", { name: "Edit crop" }).click();
  await background.click();
  assert.equal(await mode("Silhouette").getAttribute("aria-pressed"), "true");
  await recrop.getByRole("button", { name: "Cancel", exact: true }).click();
  // Settings of the mode that is not showing count as unsaved work too. Then the
  // focus returns to the button that opened the dialog.
  await lost.getByText("Download STL files").click();
  await lost.getByText("Downloaded").waitFor();
  const editCrop = lost.getByRole("button", { name: "Edit crop" });
  const focused = () =>
    editCrop.evaluate((el) => el === document.activeElement);
  await editCrop.press("Enter");
  await background.click();
  await background.click();
  await asks(lost, false);
  await background.click();
  await mode("Contrast").click();
  await background.click();
  await asks(lost, true);
  await lost.keyboard.press("Escape");
  await recrop.waitFor({ state: "detached" });
  assert.ok(await focused(), "focus after Escape");
  await asks(lost, false);
  await editCrop.press("Enter");
  await recrop.getByRole("application").press("ArrowRight");
  await lost.waitForFunction(
    () => !document.querySelector(".cropDone").disabled,
  );
  await recrop.getByRole("button", { name: "Generate shadow" }).press("Enter");
  await recrop.waitFor({ state: "detached" });
  assert.ok(await focused(), "focus after Generate shadow");
  await lost.getByText("Ready to download").waitFor();
  // Pictures dropped on the open guide stay ignored after it is closed.
  await lost.getByRole("button", { name: "Assembly guide" }).click();
  await lost.evaluate(async () => {
    const blob = await (await fetch("/art/wolf.png")).blob();
    const data = new DataTransfer();
    for (const name of ["a.png", "b.png"])
      data.items.add(new File([blob], name, { type: "image/png" }));
    document
      .querySelector(".app")
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: data, bubbles: true }),
      );
    document.querySelector(".guide").close();
  });
  await lost.waitForTimeout(500);
  assert.equal(await recrop.count(), 0);
  // Zoom stops at its limits.
  const closer = lost.getByRole("button", { name: "Zoom in" });
  for (let i = 0; i < 15; i++) await closer.click();
  assert.ok(await closer.isDisabled());
  await lost.close();
  assert.deepEqual(errors, []);
  console.log("The editor recovers. Screenshot in", dir);
} finally {
  await b.close();
  await server.close();
}
