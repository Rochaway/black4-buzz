// Headless Chromium through the pinned Playwright: a local page loads and
// screenshots, then a public one (skipped when there is no network).
//   node machine/tests/linux/browser-check.mjs ~/workforce
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { statSync } from "node:fs";
const root = process.argv[2] || `${process.env.HOME}/workforce`;
const { chromium } = createRequire(`${root}/vendor/browser/node_modules/`)("playwright");
const server = createServer((_, res) => { res.setHeader("content-type", "text/html"); res.end("<title>Black 4 browser check</title><h1>It works</h1><form><input name=q value=ready></form>"); });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const local = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ headless: true });
console.log("chromium", browser.version(), "headless");
const page = await browser.newPage();
await page.goto(local);
console.log("local page title:", await page.title(), "| input value:", await page.inputValue("input[name=q]"));
const shot = `${root}/run/browser-check.png`;
await page.screenshot({ path: shot });
console.log("screenshot:", shot, statSync(shot).size, "bytes");
try {
  await page.goto("https://example.com/", { waitUntil: "domcontentloaded", timeout: 20000 });
  console.log("example.com title:", await page.title());
} catch (e) { console.log("example.com not reached (no network?):", String(e).split("\n")[0]); }
await browser.close();
server.close();
