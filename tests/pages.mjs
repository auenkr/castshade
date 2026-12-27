// Checks the built pages: what a crawler receives, then what a person clicks.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { designs } from "../src/catalog.ts";
import { pages, site } from "../src/seo.ts";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const base = server.resolvedUrls.local[0].slice(0, -1);
const b = await chromium.launch();
try {
  const text = async (path) => {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    return response.text();
  };
  const sitemap = await text("/sitemap.xml");
  assert.equal(sitemap.match(/<loc>/g).length, pages.length);
  const links = new Set();
  for (const page of pages) {
    const html = await text(page.path);
    assert.equal(html.match(/<h1/g).length, 1, page.path);
    assert.equal(html.match(/<title>/g).length, 1, page.path);
    assert.ok(html.includes(`rel="canonical" href="${page.url}"`), page.path);
    assert.ok(sitemap.includes(`<loc>${page.url}</loc>`));
    const data = html.match(/application\/ld\+json">(.*?)<\/script>/)[1];
    assert.equal(JSON.parse(data)["@graph"].length, page.data.length);
    for (const [, link] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g))
      links.add(link.replace(/#.*/, ""));
    links.add(page.image.replace(site, ""));
  }
  // The home page must describe the lamp without JavaScript.
  assert.match(await text("/"), /What is a shadow lamp\?/);
  assert.match(await text("/editor"), /class="layerLoader"/);
  for (const link of links) {
    const response = await fetch(base + link);
    assert.equal(response.status, 200, link);
    if (/\.(webp|jpg|png)$/.test(link))
      assert.match(response.headers.get("content-type"), /^image/, link);
  }
  for (const { art } of designs)
    assert.match(
      (await fetch(base + art)).headers.get("content-type"),
      /^image/,
    );

  const p = await b.newPage({ viewport: { width: 1320, height: 850 } });
  const errors = [],
    loaded = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => loaded.push(r.url()));
  p.setDefaultTimeout(30000);
  // The editor asks before unsaved work is left behind.
  const asked = [];
  let leave = true;
  p.on("dialog", (d) => {
    asked.push(d.type());
    return leave ? d.accept() : d.dismiss();
  });
  await p.goto(base + "/");
  await p.waitForLoadState("networkidle");
  // The editor and its image model are large. The home page must not fetch them.
  for (const url of loaded.filter((url) => /\/(assets|models)\//.test(url)))
    assert.ok(
      statSync(join("dist", new URL(url).pathname)).size < 400_000,
      url,
    );
  await p.getByRole("button", { name: "Horned dragon" }).click();
  assert.match(await p.locator(".wallLight img").getAttribute("src"), /dragon/);
  await p.getByRole("link", { name: "Catalog" }).first().click();
  await p.getByRole("heading", { name: "Shadow lamp designs" }).waitFor();
  assert.match(await p.title(), /Catalog/);
  assert.equal(await p.locator(".shadows li").count(), designs.length);
  assert.equal(await p.getByRole("link", { name: "Faith" }).count(), 0);
  await p.getByRole("link", { name: "Animals" }).click();
  await p.waitForURL(/group=Animals/);
  // Back and Forward retrace the filters.
  const filtered = (name) =>
    p.locator(".filters [aria-current]", { hasText: name }).waitFor();
  await p.locator(".filters a", { hasText: "Places" }).click();
  await filtered("Places");
  await p.goBack();
  await filtered("Animals");
  await p.goBack();
  await filtered("All");
  await p.goForward();
  await filtered("Animals");
  assert.equal(
    await p.locator(".shadows li").count(),
    designs.filter((d) => d.group === "Animals").length,
  );
  await p.getByRole("link", { name: "Lion" }).click();
  await p.getByText("Open in the editor").waitFor();
  // Going back keeps the filter.
  await p.goBack();
  await p.locator(".filters [aria-current]", { hasText: "Animals" }).waitFor();
  assert.equal(
    await p.locator(".shadows li").count(),
    designs.filter((d) => d.group === "Animals").length,
  );
  await p.getByRole("link", { name: "Lion" }).click();
  await p.getByText("Open in the editor").waitFor();
  await p.getByRole("button", { name: "Front close-up" }).click();
  await p.locator(".frontDetail img").evaluate((image) => image.decode());
  await p.getByRole("button", { name: "Wall shadow" }).click();
  await p.locator(".wallLight img").waitFor();
  assert.equal(
    await p.locator('link[rel="canonical"]').getAttribute("href"),
    site + "/catalog/lion",
  );
  await p.getByText("Open in the editor").click();
  await p.getByText("Ready to download").waitFor();
  assert.equal(await p.locator(".source b").innerText(), "Lion");
  await p.locator(".cover img.glow").waitFor();
  assert.equal(await p.locator(".swatches input").inputValue(), "#ff9a3c");
  await p.goBack();
  await p.getByRole("heading", { name: "Lion" }).waitFor();
  // A design links back to the filter it was opened from.
  await p.goto(base + "/catalog?group=Animals");
  await p.getByRole("link", { name: "Lion" }).click();
  await p.locator("a.back", { hasText: "Animals" }).waitFor();
  await p.reload();
  await p.locator("a.back", { hasText: "Animals" }).click();
  await p.waitForURL(/catalog\/?\?group=Animals/);
  await p.getByRole("button", { name: "Choose a picture" }).waitFor();
  // A file that is not a picture is answered on screen, not below the grid.
  await p.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "a.pdf", { type: "application/pdf" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: data }));
  });
  const box = await p.locator(".toast[role=alert]").boundingBox();
  assert.ok(box.y > 0 && box.y + box.height <= 850);
  // A picture that is too large is refused before the editor opens.
  await p.evaluate(() => {
    const data = new DataTransfer();
    const large = new Uint8Array(33 * 1024 * 1024);
    data.items.add(new File([large], "a.png", { type: "image/png" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: data }));
  });
  await p.locator(".toast", { hasText: "too large" }).waitFor();
  assert.match(p.url(), /catalog/);
  // The prerendered page shows a picker before React has taken it over.
  const live = () =>
    p.waitForFunction(() => {
      const input = document.querySelector("input[type=file]");
      return !!input && Object.keys(input).some((k) => k.startsWith("__react"));
    });
  // A picture chosen on the home page opens in the editor's preview.
  await p.goto(base + "/");
  await live();
  await p.locator("input[type=file]").setInputFiles("public/art/wolf.png");
  await p.waitForURL(/\/editor$/);
  const crop = p.getByRole("dialog", { name: "Preview your shadow" });
  await crop.waitFor();
  // Two-tone art keeps its details, even where a subject could be found.
  const generate = crop.getByRole("button", { name: "Generate shadow" });
  const usable = () =>
    p.waitForFunction(() => !document.querySelector(".cropDone:disabled"));
  await usable();
  assert.equal(
    await crop
      .getByRole("button", { name: "Contrast" })
      .getAttribute("aria-pressed"),
    "true",
  );
  await crop.getByRole("button", { name: "Cancel", exact: true }).click();
  // Reset returns to the settings that suit the picture. This one is bright on
  // dark, so that includes inversion.
  await p.locator("aside input[type=file]").setInputFiles({
    name: "bright.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100"/><circle cx="50" cy="50" r="30" fill="#fff"/></svg>',
    ),
  });
  await usable();
  const picture = () =>
    p
      .locator(".cropStage canvas")
      .first()
      .evaluate((c) => c.toDataURL());
  const centered = await picture();
  for (let i = 0; i < 5; i++) await p.locator(".cropStage").press("ArrowLeft");
  assert.notEqual(await picture(), centered);
  await generate.click();
  await p.getByText("Ready to download").waitFor();
  // Reset crop centers an added picture again, also after a move was applied.
  await p.getByRole("button", { name: "Edit crop" }).click();
  assert.notEqual(await picture(), centered);
  await crop.getByRole("button", { name: "Reset crop" }).click();
  assert.equal(await picture(), centered);
  await usable();
  await generate.click();
  await p.getByText("Ready to download").waitFor();
  const reset = p.getByRole("button", { name: "Reset settings" });
  const inverted = p.getByRole("switch", { name: "Invert shadow" });
  const cutoff = p.locator("aside").getByRole("slider", { name: "Threshold" });
  const first = await cutoff.getAttribute("aria-valuenow");
  assert.ok(await inverted.isChecked());
  assert.ok(await reset.isDisabled());
  await cutoff.press("ArrowRight");
  await reset.click();
  assert.equal(await cutoff.getAttribute("aria-valuenow"), first);
  assert.ok(await inverted.isChecked());
  // Without its front picture a design must not look ready, or export.
  await p.route(/assets\/wolf-.*\.(js|ts)$/, (route) => route.abort());
  await p.goto(base + "/editor?design=wolf");
  const save = p.getByRole("button", { name: "Download STL files" });
  await p.getByText("The front picture did not load.").waitFor();
  assert.ok(await save.isDisabled());
  assert.equal(await p.getByText("Ready to download").count(), 0);
  await p.getByRole("button", { name: "Try again" }).click();
  await p.getByText("The front picture did not load.").waitFor();
  await p.getByRole("button", { name: "Use a plain front" }).click();
  await p.getByText("Ready to download").waitFor();
  assert.ok(await save.isEnabled());
  await p.unroute(/assets\/wolf-.*\.(js|ts)$/);
  // Back online, switching the front picture on loads it again.
  await p.getByRole("switch", { name: "Front picture" }).click();
  await p.locator(".cover img.glow").waitFor();
  // "Try again" works even where the browser remembers the failed import, and
  // it keeps the changes made in the meantime.
  await p.route(/assets\/wolf-.*\.(js|ts)$/, (route) => route.abort());
  await p.goto(base + "/editor?design=wolf");
  await p.getByText("The front picture did not load.").waitFor();
  await p.getByRole("button", { name: "Red LED" }).click();
  // Full view covers the status, so it shows the failure itself.
  await p.getByRole("button", { name: "Full view", exact: true }).click();
  await p.unroute(/assets\/wolf-.*\.(js|ts)$/);
  await p.route(/assets\/wolf-.*\.js$/, (route) => route.abort());
  const failure = p.getByRole("alert");
  // On a phone too, full view says that it is trying again.
  const desktop = p.viewportSize();
  await p.setViewportSize({ width: 390, height: 844 });
  let answer;
  const held = new Promise((done) => (answer = done));
  await p.route(/assets\/wolf-.*\.ts$/, async (route) => {
    await held;
    await route.continue();
  });
  await failure.getByRole("button", { name: "Try again" }).click();
  await p.locator(".beamStatus").getByText("Fitting front cover…").waitFor();
  await p.getByRole("status").getByText("Fitting front cover…").waitFor();
  answer();
  await p.locator(".cover img.glow").waitFor();
  await p.setViewportSize(desktop);
  assert.equal(await failure.count(), 0);
  await p.getByRole("button", { name: "Exit full view" }).click();
  await p.getByText("Ready to download").waitFor();
  assert.equal(
    await p
      .getByRole("button", { name: "Red LED" })
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.unroute(/assets\/wolf-.*\.js$/);
  // The very first change can be undone, however soon it comes.
  await p.goto(base + "/editor?design=wolf");
  await p.evaluate(
    () =>
      new Promise((done) => {
        new MutationObserver((_, watch) => {
          if (!document.querySelector(".status.ready")) return;
          watch.disconnect();
          document.querySelector('[aria-label="Red LED"]').click();
          done();
        }).observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
        });
      }),
  );
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(
    await p
      .getByRole("button", { name: "Blue LED" })
      .getAttribute("aria-pressed"),
    "true",
  );
  // Two quick clicks are two steps, so one undo takes back only the second.
  await p.getByText("Ready to download").waitFor();
  await p.evaluate(async () => {
    const click = async (name) => {
      document.querySelector(`[aria-label="${name}"]`).click();
      await new Promise((done) => setTimeout(done, 20));
    };
    await click("Red LED");
    await click("Front picture");
    await click("Undo");
  });
  const frontSwitch = p.getByRole("switch", { name: "Front picture" });
  assert.ok(await frontSwitch.isChecked());
  const red = p.getByRole("button", { name: "Red LED" });
  assert.equal(await red.getAttribute("aria-pressed"), "true");
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await red.getAttribute("aria-pressed"), "false");
  // Each gesture is one step: two quick clicks on a slider are two, and a drag
  // with a pause in it is one. So is a visit to the color picker.
  const track = p.locator("aside [data-slot=slider]").first();
  const level = p.locator("aside").getByRole("slider", { name: "Threshold" });
  const now = () => level.getAttribute("aria-valuenow");
  const ready = p.getByText("Ready to download");
  await ready.waitFor();
  const slot = await track.boundingBox();
  const at = (part) => [slot.x + slot.width * part, slot.y + slot.height / 2];
  const initial = await now();
  await p.mouse.click(...at(0.5));
  const firstClick = await now();
  await p.mouse.click(...at(0.55));
  assert.notEqual(await now(), firstClick);
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await now(), firstClick);
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await now(), initial);
  await ready.waitFor();
  await p.mouse.move(...at(0.5));
  await p.mouse.down();
  await ready.waitFor({ state: "hidden" });
  await ready.waitFor();
  await p.waitForTimeout(400);
  await p.mouse.move(...at(0.55));
  await p.mouse.up();
  await ready.waitFor();
  await p.waitForTimeout(400);
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await now(), initial);
  await ready.waitFor();
  // A drag that ends where it began is no step, and leaves redo alone.
  const redo = p.getByRole("button", { name: "Redo" });
  const undoable = await p.getByRole("button", { name: "Undo" }).isEnabled();
  assert.ok(await redo.isEnabled());
  const origin = (Number(initial) - 1) / 98;
  await p.mouse.move(...at(origin));
  await p.mouse.down();
  await p.mouse.move(...at(0.55));
  assert.notEqual(await now(), initial);
  await ready.waitFor({ state: "hidden" });
  await ready.waitFor();
  await p.mouse.move(...at(origin));
  await p.mouse.up();
  assert.equal(await now(), initial);
  await ready.waitFor();
  await p.waitForTimeout(400);
  assert.ok(await redo.isEnabled());
  assert.equal(
    await p.getByRole("button", { name: "Undo" }).isEnabled(),
    undoable,
  );
  // The same, right after two undos and while the design is still being
  // checked, with an equal design further on in the history.
  await level.press("ArrowRight");
  await ready.waitFor();
  await level.press("ArrowLeft");
  await ready.waitFor();
  await p.waitForTimeout(400);
  await level.evaluate(async (thumb) => {
    const wait = () => new Promise((done) => setTimeout(done, 20));
    for (let i = 0; i < 2; i++) {
      document.querySelector("[aria-label=Undo]").click();
      await wait();
    }
    for (const key of ["ArrowRight", "ArrowLeft"]) {
      thumb.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      await wait();
    }
    thumb.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
  });
  await ready.waitFor();
  await p.waitForTimeout(400);
  assert.equal(await now(), initial);
  await redo.click();
  assert.equal(await now(), String(Number(initial) + 1));
  await redo.click();
  assert.equal(await now(), initial);
  assert.ok(await redo.isDisabled());
  await ready.waitFor();
  const custom = p.getByLabel("Custom LED color");
  const color = await custom.inputValue();
  await custom.evaluate(async (input) => {
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set;
    for (const value of ["#112233", "#445566"]) {
      set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((done) => setTimeout(done, 400));
    }
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await p.waitForTimeout(400);
  assert.equal(await custom.inputValue(), "#445566");
  await p.getByRole("button", { name: "Undo" }).click();
  assert.equal(await custom.inputValue(), color);
  // Both resets return to the catalog's own mode, position and brightness.
  await p.goto(base + "/editor?design=lion");
  await p.getByText("Ready to download").waitFor();
  const zoom = p.locator("aside").getByRole("slider", { name: "Image scale" });
  const placed = [
    await zoom.getAttribute("aria-valuenow"),
    await cutoff.getAttribute("aria-valuenow"),
  ];
  const original = () =>
    p.locator(".cropStage").evaluate((stage) => {
      const c = stage.querySelector("canvas");
      return c.toDataURL();
    });
  // Nothing that the analysis is about to set can be changed before it ends.
  assert.deepEqual(
    await p.evaluate(async () => {
      [...document.querySelectorAll(".sourceEdit")].at(-1).click();
      await new Promise((done) => setTimeout(done));
      const dialog = document.querySelector(".cropDialog");
      // The picture itself follows a drag straight away.
      const stage = dialog.querySelector(".cropStage");
      const source = stage.querySelector("canvas");
      const press = async (key) => {
        stage.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
        await new Promise((done) => setTimeout(done));
      };
      const empty = document.createElement("canvas");
      empty.width = source.width;
      empty.height = source.height;
      const blank = empty.toDataURL();
      while (source.toDataURL() === blank)
        await new Promise((done) => setTimeout(done));
      const start = source.toDataURL();
      await press("ArrowLeft");
      const moved = source.toDataURL() !== start;
      await press("ArrowRight");
      return [
        moved,
        dialog.querySelector('[role=slider][aria-label="Threshold"]').dataset
          .disabled,
        dialog.querySelector('[aria-label="Invert shadow"]').disabled,
        dialog.querySelector(".cropActions button").disabled,
      ];
    }),
    [true, "", true, true],
  );
  await usable();
  const before = await original();
  await crop.getByRole("switch", { name: "Remove background" }).click();
  await crop.getByText("choose Contrast below").waitFor();
  await p.locator(".cropStage").press("ArrowLeft");
  await crop.getByRole("button", { name: "Reset crop" }).click();
  await usable();
  assert.equal(await original(), before);
  await crop.getByRole("switch", { name: "Remove background" }).click();
  await usable();
  await generate.click();
  await p.getByText("choose Contrast in Edit crop").waitFor();
  await p.getByText("Ready to download").waitFor();
  await reset.click();
  assert.equal(await p.getByText("choose Contrast in Edit crop").count(), 0);
  assert.ok(await reset.isDisabled());
  await p.getByText("Ready to download").waitFor();
  assert.deepEqual(
    [
      await zoom.getAttribute("aria-valuenow"),
      await cutoff.getAttribute("aria-valuenow"),
    ],
    placed,
  );
  await p.getByRole("button", { name: "Edit crop" }).click();
  await usable();
  assert.equal(await original(), before);
  await crop.getByRole("button", { name: "Cancel", exact: true }).click();
  // Full view covers the settings, so the keyboard must not reach them.
  await p.getByRole("button", { name: "Full view", exact: true }).click();
  assert.ok(await p.evaluate(() => document.querySelector("aside").inert));
  await p.keyboard.press("Escape");
  assert.ok(!(await p.evaluate(() => document.querySelector("aside").inert)));
  // Links shared before the editor moved.
  await p.goto(base + "/?example=throne");
  await p.waitForURL(/\/editor\?design=loki/);
  await p.goto(base + "/catalog/nothing");
  await p.getByRole("heading", { name: "Page not found" }).waitFor();
  for (const path of ["/", "/catalog", "/catalog/medusa"]) {
    await p.setViewportSize({ width: 360, height: 740 });
    await p.goto(base + path);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      path,
    );
    // React replaces the prerendered header, which must not happen midway.
    await p.waitForFunction(() => {
      const button = document.querySelector("header .button");
      return (
        !!button && Object.keys(button).some((k) => k.startsWith("__react"))
      );
    });
    // The page clips what sticks out, so measure the header itself.
    for (const width of [390, 375, 360, 320]) {
      await p.setViewportSize({ width, height: 740 });
      const button = await p.locator("header .button").boundingBox();
      const brand = await p.locator("header .brand").boundingBox();
      const nav = await p.locator("header nav").boundingBox();
      assert.ok(button.x + button.width <= width - 19, `${path} ${width}`);
      assert.ok(brand.x + brand.width <= nav.x, `${path} ${width}`);
      const mark = await p.locator("header .brand svg").boundingBox();
      assert.ok(mark.width >= 28, `${path} ${width}`);
    }
  }
  assert.deepEqual(errors, []);
  // A link followed while the editor is still loading wins over the picture.
  let release;
  const released = new Promise((done) => (release = done));
  await p.route(/assets\/Editor.*\.js$/, async (route) => {
    await released;
    await route.continue();
  });
  await p.goto(base + "/catalog");
  await live();
  await p.locator("input[type=file]").setInputFiles("public/art/wolf.png");
  await p.getByText("Opening the editor…").waitFor();
  await p.locator('a[href^="/catalog/medusa"]').click();
  await p.waitForURL(/\/catalog\/medusa/);
  const arrived = p.waitForResponse(/assets\/Editor.*\.js$/);
  release();
  await (await arrived).finished();
  await p.waitForTimeout(1500);
  assert.equal(new URL(p.url()).pathname, "/catalog/medusa");
  // The picture that was left behind must not turn up later.
  await p.locator('main a[href^="/editor"]').first().click();
  await p.getByText("Ready to download").waitFor();
  assert.equal(await crop.count(), 0);
  await p.unroute(/assets\/Editor.*\.js$/);
  // If the editor cannot load, the visitor stays here and is told why.
  await p.route(/assets\/Editor.*\.js$/, (route) => route.abort());
  await p.goto(base + "/catalog");
  await live();
  await p.locator("input[type=file]").setInputFiles("public/art/wolf.png");
  await p.getByRole("alert").getByText("The editor did not load.").waitFor();
  assert.equal(new URL(p.url()).pathname, "/catalog");
  // A design page is read in the order it is seen: the introduction, the lamp
  // with its buttons, then the details. Beside the text, the lamp starts level.
  for (const width of [1320, 720, 390]) {
    await p.setViewportSize({ width, height: 850 });
    await p.goto(base + "/catalog/lion");
    await p.locator(".hero.design .lamp").waitFor();
    const parts = await p.locator(".hero.design > div").evaluateAll((all) =>
      all.map((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return { name: el.className, left, right, top, bottom };
      }),
    );
    const [intro, lamp, details] = parts;
    assert.deepEqual([lamp.name, details.name], ["lamp", "details"]);
    assert.ok(details.top >= intro.bottom - 1);
    if (width > 860) {
      assert.ok(lamp.left >= intro.right && lamp.top <= intro.top + 1);
      assert.ok(details.top - intro.bottom < 60);
    } else {
      assert.ok(lamp.top >= intro.bottom - 1);
      assert.ok(details.top >= lamp.bottom - 1);
    }
  }
  // Tabbing through the settings never lands behind the download bar, not even
  // while it is taller because of a message.
  await p.unroute(/assets\/Editor.*\.js$/);
  await p.route(/fronts|\/assets\/[^/]*\.(webp|svg)/, (route) => route.abort());
  for (const [width, height] of [
    [1320, 600],
    [844, 390],
    [390, 640],
  ]) {
    await p.setViewportSize({ width, height });
    await p.goto(base + "/editor?design=lion");
    // The page order is the order on screen: the preview is first on a phone.
    const previewFirst = () =>
      p.evaluate(
        () =>
          !!(
            document
              .querySelector("article")
              .compareDocumentPosition(document.querySelector("aside")) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
      );
    await p.locator(".source").waitFor();
    assert.equal(await previewFirst(), width <= 740);
    await p.evaluate(() => {
      window.kept = document.querySelector(".wall canvas");
    });
    await p.setViewportSize({ width: width <= 740 ? 1000 : 390, height });
    await p.waitForTimeout(200);
    assert.equal(await previewFirst(), width > 740);
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(200);
    assert.equal(await previewFirst(), width <= 740);
    assert.ok(await p.evaluate(() => window.kept.isConnected));
    await p.locator(".source").focus();
    let seen = 0;
    for (; seen < 60; seen++) {
      const covered = await p.evaluate(() => {
        const el = document.activeElement;
        if (el.closest(".finish")) return "end";
        if (!el.closest("aside section")) return "";
        const { top, bottom } = el.getBoundingClientRect();
        const bar = document.querySelector(".finish").getBoundingClientRect();
        const view = document.querySelector("article").getBoundingClientRect();
        const above = innerWidth <= 740 && top < view.bottom;
        return bottom > bar.top || above ? el.outerHTML.slice(0, 200) : "";
      });
      if (covered === "end") break;
      assert.equal(covered, "", `${width} × ${height}`);
      await p.keyboard.press("Tab");
      if (await p.evaluate(() => !document.activeElement.closest("aside")))
        break;
    }
    assert.ok(seen > 12, `${seen} settings reached`);
  }
  // The selected color shows the focus too, and a file that is not a picture
  // is refused out loud.
  const chosen = p.locator(".swatches [aria-pressed=true]");
  await p.locator(".swatches button").first().focus();
  await p.keyboard.press("Enter");
  assert.equal(
    await chosen.evaluate((el) => getComputedStyle(el).outlineColor),
    "rgb(255, 186, 101)",
  );
  await p.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "a.pdf", { type: "application/pdf" }));
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data }));
  });
  await p.getByText("That file is not a picture.").waitFor();
  // On a phone the settings stay in place while full view is open.
  // Playwright's own click would scroll the page, so aim the mouse by hand.
  const press = async (name) => {
    const box = await p
      .getByRole("button", { name, exact: true })
      .boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const y = await p.evaluate(() => window.scrollY);
  assert.ok(y > 100);
  await press("Full view");
  await p.mouse.move(195, 400);
  await p.mouse.wheel(0, 500);
  await p.waitForTimeout(200);
  await press("Exit full view");
  const back = await p.evaluate(() => window.scrollY);
  assert.ok(Math.abs(back - y) < 2, `${back} instead of ${y}`);
  assert.equal(await p.locator("h1").count(), 1);
  // Leaving with changes asks first. An unchanged design does not.
  await p.setViewportSize({ width: 1320, height: 850 });
  asked.length = 0;
  leave = false;
  await p.locator("header a[href='/catalog']").click();
  await p.waitForTimeout(300);
  assert.deepEqual(asked, ["confirm"]);
  assert.equal(new URL(p.url()).pathname, "/editor");
  leave = true;
  await p.locator("header a[href='/catalog']").click();
  await p.getByRole("button", { name: "Choose a picture" }).waitFor();
  assert.deepEqual(asked, ["confirm", "confirm"]);
  await p.goto(base + "/editor?design=lion");
  await p.locator(".source").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".source img").naturalWidth > 0,
  );
  await p.locator("header a[href='/catalog']").click();
  await p.getByRole("button", { name: "Choose a picture" }).waitFor();
  assert.deepEqual(asked, ["confirm", "confirm"]);
  // The front close-up belongs to one lamp only.
  await p.unroute(/fronts|\/assets\/[^/]*\.(webp|svg)/);
  await p.goto(base + "/catalog");
  await live();
  await p.locator('a[href^="/catalog/medusa"]').click();
  await p.waitForURL(/\/catalog\/medusa/);
  const front = p.getByRole("button", { name: /Front/ });
  await front.click();
  assert.equal(await front.getAttribute("aria-pressed"), "true");
  await p.locator("main a[href^='/catalog/']").last().click();
  await p.waitForURL((url) => !url.pathname.endsWith("medusa"));
  assert.equal(await front.getAttribute("aria-pressed"), "false");
  // An unusable picture does not hide the good one that came with it.
  await p.goto(base + "/catalog");
  await live();
  await p.evaluate(async () => {
    const blob = await (await fetch("/art/wolf.png")).blob();
    const data = new DataTransfer();
    data.items.add(new File([], "empty.png", { type: "image/png" }));
    data.items.add(new File(["x"], "broken.png", { type: "image/png" }));
    data.items.add(new File([blob], "wolf.png", { type: "image/png" }));
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data }));
  });
  await p.waitForURL(/\/editor/);
  await crop.waitFor();
  await usable();
  console.log(`${pages.length} pages passed.`);
} finally {
  await b.close();
  await server.close();
}
