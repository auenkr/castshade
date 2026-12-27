// Writes one HTML file per page and the sitemap, after "vite build".
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { body, missing, pages } from "../node_modules/.prerender/prerender.js";

const template = readFileSync("dist/index.html", "utf8");
const escape = (text) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const editor = `<noscript>The Castshade editor needs JavaScript.</noscript>
<div class="editorBoot"><i class="layerLoader" aria-hidden="true"><span></span></i><h1>Shadow lamp editor</h1><p role="status">Preparing the workspace…</p></div>`;

function head(page) {
  const meta = (key, name, content) =>
    `<meta ${key}="${name}" content="${escape(content)}" />`;
  return [
    `<title>${escape(page.title)}</title>`,
    meta("name", "description", page.description),
    page === missing
      ? meta("name", "robots", "noindex")
      : meta("name", "robots", "index, follow, max-image-preview:large"),
    page === missing ? "" : `<link rel="canonical" href="${page.url}" />`,
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", "Castshade"),
    meta("property", "og:url", page.url),
    meta("property", "og:title", page.title.replace(" | Castshade", "")),
    meta("property", "og:description", page.description),
    meta("property", "og:image", page.image),
    meta("property", "og:image:alt", page.imageAlt),
    meta("name", "twitter:card", "summary_large_image"),
    `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@graph": page.data,
    }).replace(/</g, "\\u003c")}</script>`,
  ].join("\n    ");
}
for (const page of [...pages, missing]) {
  const html = page.path === "/editor" ? editor : await body(page.path);
  if (!html.includes("<h1")) throw Error("Nothing rendered for " + page.path);
  const file = `dist${page.path === "/" ? "/index" : page.path}.html`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    template
      .replace(/<title>.*<\/title>/, () => head(page))
      .replace('<div id="root"></div>', () => `<div id="root">${html}</div>`),
  );
}
const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  "dist/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${p.url}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
</urlset>
`,
);
console.log(`Wrote ${pages.length + 1} pages and the sitemap.`);
process.exit(0);
