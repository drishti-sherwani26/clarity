import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1440, 1024, 768, 375]) {
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await p.route("http://clarity.test/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({
        path:
          path.startsWith("/assets/") ||
          path.endsWith(".png") ||
          path.endsWith(".webmanifest")
            ? "dist" + path
            : "dist/index.html",
      });
    });
    await p.goto("http://clarity.test/");
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const box = p.getByRole("checkbox").first();
    await box.waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(450);
    await p.screenshot({ path: "tests/" + width + ".png", fullPage: true });
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll("article,.row,header,.studio")].every(
            (e) => e.scrollWidth <= e.clientWidth + 1,
          ),
      ),
    );
    await box.click();
    await p.reload();
    await box.waitFor();
    assert.equal(await box.getAttribute("aria-checked"), "true");
    await p.getByLabel("Capture idea").fill("New opportunity");
    await btn("Save to inbox").click();
    await p.waitForURL("**/smart-inbox");
    await p.reload();
    await p.getByText("New opportunity").click();
    await p.getByLabel("Title", { exact: true }).fill("Edited");
    await btn("Save").click();
    await p.getByText("Edited", { exact: true }).waitFor();
    await p.locator("article a").click();
    await p.locator(".studio").click();
    await p.waitForURL("**/recording-studio");
    await btn("Switch theme").click();
    if (width < 1101) await btn("Menu").click();
    await p.getByRole("link", { name: "Learning", exact: true }).click();
    await p.waitForURL("**/learning");
    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await p.close();
  }
} finally {
  await browser.close();
}
