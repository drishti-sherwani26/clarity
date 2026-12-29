import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const p = await browser.newPage({ serviceWorkers: "block" });
const errors = [];
p.on("pageerror", (err) => errors.push(err.message));
p.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const root = "https://clarity.test";
await p.route(root + "/**", (r) => {
  const path = new URL(r.request().url()).pathname;
  return r.fulfill({
    path:
      path.startsWith("/assets/") || /\.(png|webmanifest)$/.test(path)
        ? "dist" + path
        : "dist/index.html",
  });
});
p.setDefaultTimeout(9000);
const button = (name) => p.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const page = async (path) => {
  await p.goto(root + "/" + path);
  await p.locator("main").waitFor();
};
try {
  await page("task-board");
  await click("New");
  await p.getByLabel("Title", { exact: true }).fill("Review data models");
  await click("Save");
  await p.locator("dialog").waitFor({ state: "hidden" });
  await p
    .locator(".record")
    .filter({ hasText: "Review data models" })
    .dragTo(p.locator(".board article").last(), {
      targetPosition: { x: 10, y: 30 },
    });
  await p
    .locator(".board article")
    .last()
    .getByText("Review data models")
    .waitFor();
  await p.reload();
  await p
    .locator(".board article")
    .last()
    .getByText("Review data models")
    .waitFor();
  await click("Calendar");
  await p.getByText("Review data models").first().waitFor();
  await page("calendar");
  await click("Day");
  await p.getByText("Review data models").waitFor();
  console.log("Task creation, drag, persistence and calendar passed");
  await page("knowledge-vault");
  await p.getByText("Microsoft AI for All seminar", { exact: true }).click();
  await p.getByLabel("Markdown notes").fill("## Revision\n\nIsolation matters");
  await p.getByText("Saved", { exact: true }).waitFor();
  await p.reload();
  await p.getByText("Isolation matters", { exact: true }).waitFor();
  await p.keyboard.press("Control+k");
  await p.getByLabel("Search entries").fill("Isolation matters");
  await p.locator("dialog .entry").first().click();
  console.log("Vault autosave and search passed");
  await page("recording-studio");
  await click("Start recording");
  await click("Pause");
  await click("Resume");
  await click("Bookmark (0)");
  await p.waitForTimeout(2700);
  await p.reload();
  await click("Recover interrupted recording");
  await click("Save recording");
  await p.getByText("Untitled session", { exact: true }).click();
  await p.locator("audio").evaluate(async (a) => {
    a.muted = true;
    await a.play();
    a.pause();
  });
  console.log(
    "Browser fake device, pause, resume, recovery and playback passed",
  );
  await page("recording-studio");
  await click("Start recording");
  await p.waitForTimeout(800);
  await click("Stop");
  await p.locator("audio").waitFor();
  console.log("Stop and preview passed");
  for (const width of [375, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 840 });
    for (const path of [
      "task-board",
      "calendar",
      "learning",
      "hackathons",
      "projects",
      "opportunities",
      "personal",
      "knowledge-vault",
      "recording-studio",
      "settings",
      "ai-assistant",
    ]) {
      await page(path);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        path + " overflow " + width,
      );
    }
    console.log("Module widths passed", width);
  }
  assert.deepEqual(errors, []);
} catch (err) {
  console.log(errors, (await p.locator("body").innerText()).slice(-400));
  throw err;
} finally {
  await browser.close();
}
