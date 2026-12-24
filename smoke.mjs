import { chromium } from "playwright";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1320, height: 850 } });
p.on("pageerror", console.error);
await p.goto("http://localhost:5173");
await p.waitForTimeout(1500);
console.log(await p.locator("body").innerText());
await p.screenshot({ path: "/tmp/page.png" });
const dl = p.waitForEvent("download");
await p.getByText("Export STL").click({ timeout: 3000 });
await (await dl).saveAs("/tmp/sample.zip");
await p.getByText("3D model").click();
await p.getByText("See inside").click();
await p.waitForTimeout(450);
await p.screenshot({ path: "/tmp/cutaway.png" });
await p.getByText("Close box").click();
await p.getByText("Explode").click();
await p.mouse.move(800, 400);
await p.mouse.down();
await p.mouse.move(980, 430, { steps: 8 });
await p.mouse.up();
await p.waitForTimeout(500);
await p.screenshot({ path: "/tmp/model.png" });
await p.setViewportSize({ width: 390, height: 844 });
await p.getByText("Wall preview").click();
await p.screenshot({ path: "/tmp/mobile.png" });
await p.locator("input").setInputFiles({
  name: "test.svg",
  mimeType: "image/svg+xml",
  buffer: Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="30"/></svg>',
  ),
});
await p.getByText("test.svg").waitFor();
await p.waitForTimeout(500);
await p.getByText("Mesh verified").waitFor({ timeout: 3000 });
await p.getByRole("switch").click();
await p
  .getByText(/No contrast/)
  .first()
  .waitFor({ timeout: 3000 });
if (await p.getByText("Export STL").isEnabled()) throw Error("invalid export");
await b.close();
