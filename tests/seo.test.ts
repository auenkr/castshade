import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { lid, maxDiameterCM, outer, plate } from "../src/editor/geometry.ts";
import { maxLedHeight } from "../src/editor/autoHeight.ts";
import { ledSpec } from "../src/editor/led.ts";

const site = "https://castshade.auenkr.com/";
const html = readFileSync("index.html", "utf8");
const llms = readFileSync("public/llms.txt", "utf8");

test("the page describes itself without JavaScript", () => {
  const title = html.match(/<title>(.*)<\/title>/)![1];
  const description = html.match(/name="description"\s+content="([^"]+)"/)![1];
  assert.ok(title.length <= 60, `title has ${title.length} characters`);
  assert.ok(description.length <= 160, `${description.length} characters`);
  assert.equal(html.match(/<h1/g)!.length, 1);
  assert.ok(html.includes(`rel="canonical" href="${site}"`));
  const data = JSON.parse(
    html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1],
  );
  assert.deepEqual(
    data["@graph"].map((item: { "@type": string }) => item["@type"]),
    ["WebSite", "WebApplication"],
  );
  // Every image and icon that the page names must exist.
  const files = [
    ...html.matchAll(
      /"(?:\/|https:\/\/castshade\.auenkr\.com\/)([\w-]+\.(?:jpg|svg))"/g,
    ),
  ];
  assert.ok(files.length >= 3);
  for (const [, file] of files) assert.ok(existsSync("public/" + file), file);
});
test("published dimensions match the model", () => {
  const depth = (height: number) => (lid(height) + plate).toFixed(1);
  for (const text of [html.replace(/\s+/g, " "), llms]) {
    assert.ok(text.includes(`${2 * outer} × ${2 * outer} mm face`));
    assert.ok(text.includes(`${depth(60)} to ${depth(maxLedHeight)} mm deep`));
    assert.ok(text.includes(`32 to ${maxDiameterCM} cm`));
    assert.ok(text.includes(ledSpec.part));
  }
});
test("crawlers are allowed and pointed to the canonical page", () => {
  const robots = readFileSync("public/robots.txt", "utf8");
  assert.ok(!/Disallow: *\S/.test(robots));
  assert.ok(robots.includes(`Sitemap: ${site}sitemap.xml`));
  assert.ok(
    readFileSync("public/sitemap.xml", "utf8").includes(`<loc>${site}</loc>`),
  );
});
