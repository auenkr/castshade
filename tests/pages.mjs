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
  assert.equal(await p.getByRole("button", { name: "Faith" }).count(), 0);
  await p.getByRole("button", { name: "Animals" }).click();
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
  await p.getByText("Mesh verified").waitFor();
  assert.equal(await p.locator(".source b").innerText(), "Lion");
  await p.locator(".cover img.glow").waitFor();
  assert.equal(await p.locator(".swatches input").inputValue(), "#ff9a3c");
  await p.goBack();
  await p.getByRole("heading", { name: "Lion" }).waitFor();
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
  }
  assert.deepEqual(errors, []);
  console.log(`${pages.length} pages passed.`);
} finally {
  await b.close();
  await server.close();
}
