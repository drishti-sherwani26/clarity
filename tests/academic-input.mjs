import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [width, height] of [
    [1440, 768],
    [1024, 768],
    [768, 900],
    [375, 812],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    await page.route("**/*", (route) => {
      const { hostname, pathname } = new URL(route.request().url());
      if (hostname !== "clarity.test") return route.abort();
      return route.fulfill({
        path:
          pathname.startsWith("/assets/") ||
          /\.(png|webmanifest)$/.test(pathname)
            ? "dist" + pathname
            : "dist/index.html",
      });
    });
    await page.goto("https://clarity.test/academics");
    await page
      .getByRole("button", { name: /Explore local demo/i })
      .click({ timeout: 2500 })
      .catch(() => {});
    const box = page.getByLabel("Complete syllabus");
    await box.waitFor({ timeout: 5000 });
    await page.getByLabel("Daily study hours").fill("2");
    const hit = () =>
      box.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [
          el.matches(":disabled"),
          getComputedStyle(el).pointerEvents,
          y,
          height,
          ...[0.1, 0.5, 0.9].map(
            (f) =>
              document.elementFromPoint(x + width / 2, y + height * f)
                ?.className ||
              document.elementFromPoint(x + width / 2, y + height * f)?.tagName,
          ),
        ];
      });
    console.log(width, await hit());
    await box.click({ timeout: 2000 });
    assert(await box.evaluate((el) => el === document.activeElement));
    await page.keyboard.type("Math: ");
    assert.equal(await box.inputValue(), "Math: ");
    const large = "Unit 1 - Graphs and trees\n".repeat(4000);
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: "https://clarity.test",
      });
    await page.evaluate((text) => navigator.clipboard.writeText(text), large);
    await page.keyboard.press("Control+v");
    assert.equal(
      (await box.inputValue()).replaceAll("\r", "") === "Math: " + large,
      true,
    );
    await box.fill("");
    await page.getByLabel("Optional syllabus file").setInputFiles({
      name: "test.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-test-only"),
    });
    console.log("file", await hit());
    await box.click({ timeout: 2000 });
    await page.keyboard.type("New text");
    assert.equal(await box.inputValue(), "New text");
    await page.keyboard.press("Control+v");
    assert.equal((await box.inputValue()).length, large.length + 8);
    assert.equal(
      await page
        .getByLabel("Optional syllabus file")
        .evaluate((el) => el.files[0]?.name),
      "test.pdf",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
