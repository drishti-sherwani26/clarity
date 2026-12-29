import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [375, 768, 1024, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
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
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto("https://clarity.test/learning");
    if (await button("Menu").isVisible()) await button("Menu").click();
    await page.getByRole("link", { name: "Academics", exact: true }).click();
    await page.getByLabel("Complete syllabus").waitFor();
    await page.getByText("Advanced settings", { exact: true }).click();
    await page.getByLabel("Daily study hours").fill("2");
    await page.getByLabel("Period system").selectOption("Quarter");
    await button("Add topic or assessment").click();
    await page.getByLabel("Subject / course").fill("Math");
    await page.getByLabel("Unit / chapter / module path").fill("Module A");
    await page.getByLabel("Topic / lesson").fill("Linear equations");
    await button("Save changes").click();
    await page.getByRole("heading", { name: "Math", exact: true }).waitFor();
    await page
      .getByRole("group", { name: "Math · Module A status" })
      .getByText("In Progress")
      .click();
    await page.getByLabel("Study date", { exact: true }).fill("2030-01-01");
    await page.getByLabel("Study hours", { exact: true }).fill("2");
    await button("Add session").click();
    const overflow = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".academic, .academic section, .ac-fields, .ac-line, .ac-bar,body",
        ),
      ]
        .filter((x) => x.scrollWidth > x.clientWidth + 2)
        .map((x) => [x.className, x.scrollWidth, x.clientWidth]),
    );
    assert.deepEqual(overflow, []);
    await button("Save changes").click();
    await button("Save changes").waitFor({ state: "hidden" });
    await page.reload();
    await page.getByText("My study plan", { exact: true }).waitFor();
    await page.getByText("2030-01-01 · 2 h", { exact: true }).waitFor();
    await button("Edit").click();
    assert.equal(
      await page.getByLabel("Study date", { exact: true }).inputValue(),
      "2030-01-01",
    );
    await page.getByLabel("Study hours", { exact: true }).fill("0.5");
    await button("Update session").click();
    await page.getByText("2030-01-01 · 30 min", { exact: true }).waitFor();
    await button("Remove").click();
    assert.equal(await page.locator(".ac-planned").count(), 0);
    assert.deepEqual(errors, []);
    console.log(width, "academic goal, schedule, overflow, reload passed");
    await page.close();
  }
} finally {
  await browser.close();
}
