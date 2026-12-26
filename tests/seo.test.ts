import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { lid, maxDiameterCM, mountSpacing } from "../src/editor/geometry.ts";
import { outer, plate } from "../src/editor/geometry.ts";
import { maxLedHeight } from "../src/editor/autoHeight.ts";
import { ledFor, leds } from "../src/editor/led.ts";
import { excludedWidth } from "../src/editor/simulator.ts";
import { designs, groups, lights } from "../src/catalog.ts";
import { facts } from "../src/facts.ts";
import { missing, pageFor, pages, site } from "../src/seo.ts";
import { results } from "../src/site/results.ts";

const llms = readFileSync("public/llms.txt", "utf8");

test("every page has its own title and description that fit in results", () => {
  for (const { title, description, path } of pages) {
    assert.ok(title.length <= 60, `${path}: title has ${title.length}`);
    assert.ok(
      description.length <= 160 && description.length > 60,
      `${path}: description has ${description.length}`,
    );
    assert.equal(pageFor(path).title, title);
    assert.equal(pageFor(path + "/").path, path);
  }
  for (const key of ["title", "description", "url"] as const)
    assert.equal(new Set(pages.map((p) => p[key])).size, pages.length);
  assert.equal(pageFor("/catalog/nothing"), missing);
});
test("catalog entries are complete and were checked in the editor", () => {
  assert.equal(new Set(designs.map((d) => d.id)).size, designs.length);
  for (const { id, art, group } of designs) {
    assert.ok(groups.includes(group));
    assert.match(id, /^[a-z-]+$/);
    for (const file of [
      art,
      `/catalog/${id}.webp`,
      `/catalog/${id}-small.webp`,
      `/catalog/${id}-front.webp`,
    ])
      assert.ok(existsSync("public" + file), file);
    assert.ok(results[id]?.match >= 80, id);
  }
});
test("published dimensions match the model", () => {
  const depth = (height: number) => (lid(height) + plate).toFixed(1);
  assert.equal(facts.face, 2 * outer);
  assert.equal(facts.depth, `${depth(60)} to ${depth(maxLedHeight)}`);
  assert.equal(facts.shadow, `32 to ${maxDiameterCM}`);
  assert.equal(facts.hidden, Math.round(excludedWidth(maxLedHeight) / 10));
  assert.equal(facts.led, ledFor(lights.green[1]).part);
  for (const [name, color] of Object.values(lights)) {
    assert.equal(ledFor(color).name, name);
    assert.equal(ledFor(color).color, color);
  }
  for (const led of leds)
    if (led.part) assert.ok(llms.includes(led.part.split(" ")[1]), led.part);
  for (const text of [
    `${facts.face} × ${facts.face} mm face`,
    `${facts.depth} mm deep`,
    `${facts.shadow} cm`,
    `about ${facts.hidden} cm`,
    `${mountSpacing} mm apart`,
    facts.led,
  ])
    assert.ok(llms.includes(text), text);
});
test("crawlers are allowed and pointed to the pages", () => {
  const robots = readFileSync("public/robots.txt", "utf8");
  assert.ok(!/Disallow: *\S/.test(robots));
  assert.ok(robots.includes(`Sitemap: ${site}/sitemap.xml`));
  for (const path of ["/", "/editor", "/catalog"])
    assert.ok(llms.includes(`(${site}${path})`));
  for (const design of designs) assert.ok(llms.includes(design.name));
});
