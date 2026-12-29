import express from "express";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const app = express();
app.use(express.static("dist"));
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const root = "http://127.0.0.1:" + server.address().port;
  await page.goto(root);
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.active,
  );
  await page.reload();
  await page.getByLabel("Capture idea").fill("Offline test");
  await page.getByRole("button", { name: "Save to inbox" }).click();
  await page.getByText("Offline test").waitFor();
  const urls = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  assert(
    urls.every(
      (u) =>
        u === "/" ||
        u.startsWith("/assets/") ||
        u.endsWith(".png") ||
        u.endsWith(".webmanifest"),
    ),
  );
  await context.setOffline(true);
  await page.reload();
  await page.getByText("Offline test").waitFor();
  console.log("Static-only app cache and offline demo navigation passed");
} finally {
  await browser.close();
  server.close();
}
