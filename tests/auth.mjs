import { empty, blank } from "../src/lib/academic.ts";
import { build } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
process.env.VITE_GOOGLE_CLIENT_ID = "test-client";
process.env.VITE_API_URL = "https://api.clarity.test";
await build({
  envFile: false,
  build: { outDir: ".test-build" },
  logLevel: "error",
});
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(8000);
  const plans = new Map();
  let documents = 0;
  const submitted = [];
  const store = new Map(),
    errors = [];
  let recording,
    job,
    attempts = 0;
  const suggested = ["Task", "Learning"].map((category, i) => ({
    category,
    title: i ? "Study graphs" : "Finish slides",
    description: "Voice draft",
    priority: "Normal",
    intent: "Commitment",
    date: "",
    time: "",
    confidence: "High",
    related: "",
    details: [],
  }));
  let block = true,
    rejectLogin = true;
  let user = null,
    csrf = "begin",
    next = "Alex";
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (r) => {
    const req = r.request(),
      { hostname, pathname } = new URL(req.url());
    const headers = {
      "access-control-allow-origin": "https://clarity.test",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers":
        req.headers()["access-control-request-headers"] || "*",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    };
    const answer = (json, status = 200) => r.fulfill({ status, headers, json });
    if (req.method() === "OPTIONS") return answer({});
    if (hostname === "clarity.test")
      return r.fulfill({
        path:
          pathname.startsWith("/assets/") ||
          /\.(png|webmanifest)$/.test(pathname)
            ? ".test-build" + pathname
            : ".test-build/index.html",
      });
    if (hostname === "accounts.google.com" && block) return r.abort();
    if (hostname === "accounts.google.com")
      return r.fulfill({
        contentType: "application/javascript",
        body: `window.google={accounts:{id:{initialize(o){if(o.client_id!=="test-client"||o.auto_select!==false||!o.nonce)throw Error("Invalid GIS settings");this.opts=o},renderButton(el){const b=document.createElement('button');b.textContent='Continue with Google';b.onclick=()=>this.opts.callback({credential:this.opts.nonce+'test'});el.replaceChildren(b)}}}}`,
      });
    if (hostname === "api.clarity.test") {
      if (pathname === "/health") return answer({ ai: true, processing: true });
      if (pathname === "/auth/session")
        return answer({ user, csrf, nonce: "fixture" });
      if (req.headers()["x-csrf-token"] !== csrf) return answer({}, 403);
      if (pathname === "/auth/google") {
        assert.equal(req.postDataJSON().credential, "fixturetest");
        if (rejectLogin) return answer({}, 401);
        user = { id: next, name: next, email: next + "@example.test" };
        csrf = next + "session";
        return answer({});
      }
      if (pathname === "/auth/logout") {
        user = null;
        csrf = "begin";
        return answer({});
      }
      if (!user) return answer({}, 401);
      if (pathname === "/academics") {
        if (req.method() === "PUT") {
          const plan = req.postDataJSON();
          plans.set(user.id, { ...plan, version: plan.version + 1 });
        }
        return answer(plans.get(user.id) || empty);
      }
      if (pathname === "/academics/capture") {
        if (req.headers()["content-type"].includes("multipart/form-data")) {
          const form = await new Response(req.postDataBuffer(), {
            headers: { "Content-Type": req.headers()["content-type"] },
          }).formData();
          submitted.push([
            JSON.parse(form.get("input")).syllabus,
            await form.get("file").text(),
          ]);
        }
        if (req.headers()["content-type"].includes("json")) {
          const request = req.postDataJSON();
          assert.match(request.syllabus, /Math.*Graphs/s);
          assert.equal(request.hours, 2);
          return answer({
            profile: {},
            rows: [
              { ...blank(), subject: "Math", group: "Unit 1", topic: "Graphs" },
              { ...blank(), subject: "Math", group: "Unit 1", topic: "Sets" },
              {
                ...blank(),
                subject: "History",
                group: "Chapter 2",
                topic: "Trade",
              },
              {
                ...blank(),
                subject: "Math",
                assessment: "Exam",
                date: "2030-05-01",
              },
              {
                ...blank(),
                subject: "Chemistry",
                topic: "Bonds",
                date: new Date(Date.now() + 86400000)
                  .toISOString()
                  .slice(0, 10),
              },
              {
                ...blank(),
                subject: "Design",
                topic: "Colour",
                date: new Date(Date.now() + 5 * 86400000)
                  .toISOString()
                  .slice(0, 10),
              },
            ],
          });
        }
        return answer({
          profile: { institution: "Test school" },
          rows: [{ ...blank(), subject: "Math", topic: "Graphs" }],
        });
      }
      if (pathname === "/academics/ask") {
        if (req.postDataJSON().question === "Simulated failure")
          return answer({ error: "Gemini rejected the request." }, 502);
        return answer({ answer: "Graphs remain." });
      }
      if (pathname === "/academics/plan")
        return answer({
          order: plans.get(user.id).rows.map((r) => r.id),
          advice: "Start with graphs.",
        });
      if (
        pathname === "/files" &&
        req.postDataBuffer().toString().startsWith("%PDF")
      ) {
        documents++;
        return answer({ file: crypto.randomUUID() });
      }
      const rows = store.get(user.id) || [];
      if (pathname === "/assistant")
        return r.fulfill({
          headers,
          contentType: "application/x-ndjson",
          body:
            JSON.stringify({ text: "Review" }) +
            "\n" +
            JSON.stringify({
              result: {
                title: "Preview",
                summary: "Review",
                tags: [],
                recommendations: [],
                requirements: [],
                actions: [
                  {
                    title: "Read chapter",
                    description: "",
                    priority: "High",
                    workspace: "Learning",
                    deadline: "",
                  },
                ],
              },
            }) +
            "\n",
        });

      if (pathname === "/files") {
        recording = req.postDataBuffer();
        return answer({ file: "recording" });
      }
      if (pathname === "/files/recording")
        return r.fulfill({
          headers,
          contentType: "audio/webm",
          body: recording,
        });
      if (pathname === "/jobs")
        return answer(job && user.id === "Alex" ? [job] : []);
      if (pathname.startsWith("/jobs/")) {
        if (req.method() === "POST") {
          job = {
            entry_id: Number(pathname.split("/")[2]),
            run: "fixture",
            state: attempts++ ? "Ready" : "Failed",
            result:
              attempts === 1
                ? undefined
                : {
                    suggestions: suggested.map((v) => ({
                      ...v,
                      title: attempts > 2 ? "Additional " + v.title : v.title,
                    })),
                    review: {},
                    segments: [{ start: 0, text: "Finish slides" }],
                    notes: {
                      title: "Meeting",
                      summary: "Voice summary",
                      tags: [],
                      recommendations: [],
                      actions: [],
                      requirements: [],
                    },
                  },
          };
          return answer({}, 202);
        }
        const { index, action, edit } = req.postDataJSON(),
          item = edit || job.result.review[index]?.item || suggested[index];
        job.result.review[index] = {
          item,
          state:
            action === "edit"
              ? "edited"
              : action === "approve"
                ? "approved"
                : "rejected",
        };
        if (action === "approve") {
          const saved = {
            ...rows.find((v) => v.page === 9),
            id: 78 + 10 * attempts + index,
            file: undefined,
            page: 2,
            title: item.title,
          };
          store.set(user.id, [saved, ...rows]);
          job.result.review[index].key = saved.id;
          return answer(saved);
        }
        return r.fulfill({ status: 204, headers });
      }
      if (req.method() === "PUT") {
        const v = req.postDataJSON();
        store.set(user.id, [...rows.filter((x) => x.id !== v.id), v]);
        return answer({});
      }
      return answer(rows);
    }
    return r.abort();
  });
  await page.goto("https://clarity.test/");
  const click = (label) =>
    page.getByRole("button", { name: label, exact: true }).click();
  const board = () =>
    page.getByRole("link", { name: "Task Board", exact: true }).click();
  await page.getByText(/Google sign-in could not load/).waitFor();
  block = false;
  await click("Retry");
  await click("Continue with Google");
  await page.getByText(/Google sign-in failed/).waitFor();
  assert.equal(store.size, 0);
  rejectLogin = false;
  await click("Retry");
  for (const name of ["Alex", "Sam", "Alex"]) {
    next = name;
    const returning = store.has(name);
    if (name === "Sam")
      await page.evaluate(() => {
        const watch = () => {
          if (
            /Read chapter|Alex@example|Task advice|Drishti/i.test(
              document.body.innerText,
            )
          )
            sessionStorage.setItem("leak", "true");
        };
        new MutationObserver(watch).observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
        });
        watch();
      });
    await click("Continue with Google");
    if (!returning) await click("Create private workspace");
    await page.locator(".hero h1").filter({ hasText: name }).waitFor();
    assert.equal(await page.getByRole("checkbox").count(), 0);
    if (name === "Alex" && !returning) {
      await page.getByRole("link", { name: "Academics", exact: true }).click();
      await page.getByLabel("Daily study hours").fill("2");
      await page.getByLabel("Optional syllabus file").setInputFiles({
        name: "outline.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 fixture"),
      });
      const syllabus = page.getByLabel("Complete syllabus");
      const picker = page.getByLabel("Optional syllabus file");
      const selected = () => picker.evaluate((el) => el.files[0]?.name);
      await syllabus.pressSequentially("Math");
      await syllabus.fill("Math\nUnit 1: Graphs");
      await page.getByLabel("Current score").fill("3");
      assert.equal(await selected(), "outline.pdf");
      await click("Generate Study Plan");
      await page.getByText(/Review outline.pdf/).waitFor();
      assert.deepEqual(submitted, [
        ["Math\nUnit 1: Graphs", "%PDF-1.4 fixture"],
      ]);
      await click("Discard");
      assert.equal(plans.size, 0);
      assert.equal(documents, 0);
      assert.equal(
        await page.getByLabel("Daily study hours").inputValue(),
        "2",
      );
      assert.equal(await selected(), "outline.pdf");
      await click("Clear file");
      assert.equal(await syllabus.inputValue(), "Math\nUnit 1: Graphs");
      await picker.setInputFiles({
        name: "second.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 second"),
      });
      assert.equal(await syllabus.inputValue(), "Math\nUnit 1: Graphs");
      await syllabus.fill("");
      assert.equal(await selected(), "second.pdf");
      await click("Clear file");
      await page.getByLabel("Daily study hours").fill("2");
      await page
        .getByLabel("Complete syllabus")
        .fill("Math\nUnit 1: Graphs\nExam 2030-05-01");
      await click("Generate Study Plan");
      await page.getByRole("heading",{name:"Review your syllabus"}).waitFor();
      assert.equal(plans.size, 0);
      const reviewPanel = page.locator(".ac-review");
      assert.equal(await page.locator(".ac-review .ac-topic").count(), 2);
      assert.equal(
        await page
          .getByRole("button", { name: "Approve & Save", exact: true })
          .count(),
        1,
      );
      await click("Unit 1");
      assert.equal(await reviewPanel.locator(".ac-topic").count(), 0);
      await click("Unit 1");
      for (const [kind, old, value] of [
        ["subject", "Math", "Mathematics"],
        ["unit", "Unit 1", "Networks"],
        ["topic", "Graphs", "Directed graphs"],
      ]) {
        await click("Edit " + kind + " " + old);
        const edit = reviewPanel.getByRole("textbox", {
          name: kind + " name",
          exact: false,
        });
        await edit.fill(value);
        await edit.press("Enter");
      }
      await reviewPanel
        .getByRole("group", { name: "Progress for Sets" })
        .getByText("Completed", { exact: true })
        .click();
      await click("History");
      await reviewPanel
        .getByRole("group", { name: "Progress for Trade" })
        .getByText("Needs Revision", { exact: true })
        .click();
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        assert(
          await reviewPanel.evaluate(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
        );
      }
      assert.equal(plans.size, 0);
      await click("Approve & Save");
      const savedView = page.getByRole("heading", { name: "My study plan" });
      await savedView.waitFor();
      const plan = plans.get(name);
      assert.equal(plan.sessions.length, 0);
      assert.equal(plan.rows[0].topic, "Directed graphs");
      assert.equal(plan.rows[1].status, "Completed");
      assert.equal(plan.rows[3].subject, "Mathematics");
      assert.equal(plan.rows[3].date, "2030-05-01");
      const networks = page.getByRole("group", {
        name: "Mathematics · Networks status",
      });
      assert.equal(
        await networks.getByText("In Progress").getAttribute("aria-pressed"),
        "true",
      );
      assert.equal(await page.locator(".ac-unit-status").count(), 4);
      assert.equal(
        await page
          .locator("select:visible,summary:visible,[aria-expanded]:visible")
          .count(),
        0,
      );
      assert(
        !(await page.getByText("Directed graphs", { exact: true }).isVisible()),
      );
      await networks.getByText("Needs Revision").click();
      await page
        .getByRole("group", { name: "Plan subject" })
        .getByText("History")
        .click();
      await page
        .getByRole("group", { name: "Plan unit" })
        .getByText("Chapter 2")
        .click();
      await page.getByLabel("Study date", { exact: true }).fill("2030-03-11");
      await page.getByLabel("Study hours", { exact: true }).fill("1.5");
      await click("Add session");
      await click("Save changes");
      await page
        .getByRole("button", { name: "Save changes" })
        .waitFor({ state: "hidden" });
      await page.reload();
      await savedView.waitFor();
      const manual = plans.get(name);
      assert.equal(manual.rows[0].status, "Needs Revision");
      assert.equal(manual.rows[1].status, "Needs Revision");
      assert.equal(manual.rows[0].topic, "Directed graphs");
      assert.equal(manual.sessions.length, 1);
      assert.equal(manual.sessions[0].item, manual.rows[2].id);
      assert.equal(manual.sessions[0].minutes, 90);
      await page.getByText("2030-03-11 · 1 h 30 min").waitFor();
      await click("Syllabus & goals");
      await page.getByLabel("Academic question").fill("Simulated failure");
      await click("Ask Gemini");
      await page.getByText("Gemini rejected the request.").waitFor();
      await page.getByLabel("Academic question").fill("What remains?");
      await click("Ask Gemini");
      await page.getByText("Graphs remain.").waitFor();
      assert.equal(plans.get(name).sessions.length, 1);
      await syllabus.fill("Additional topics");
      await picker.setInputFiles({
        name: "combined.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 approved"),
      });
      await click("Generate Study Plan");
      await page.getByText(/Review combined.pdf/).waitFor();
      await click("Approve & Save");
      await savedView.waitFor();
      assert.deepEqual(plans.get(name).sessions, manual.sessions);
      await click("Syllabus & goals");
      await page.getByText("combined.pdf ↓").waitFor();
      assert.equal(documents, 1);
      assert.equal(await selected(), "combined.pdf");
      assert.equal(await syllabus.inputValue(), "Additional topics");
      assert.deepEqual(submitted.at(-1), [
        "Additional topics",
        "%PDF-1.4 approved",
      ]);
      await page.getByRole("link", { name: "Overview", exact: true }).click();
      await click("Ask AI");
      await page.getByLabel("Question").fill("Task advice");
      await click("Ask");
      await click("Review task · Read chapter");
      assert(![...store.values()].flat().some((x) => x.page === 2));
      await click("Approve task");
      await page.locator("dialog").waitFor({ state: "hidden" });
      await board();
      await page.locator(".board").waitFor();
      await page.getByText("Read chapter", { exact: true }).waitFor();

      await page
        .getByRole("link", { name: "Recording Studio", exact: true })
        .click();
      await click("Start recording");
      await page.waitForTimeout(900);
      await click("Stop");
      await page.getByText(/Processing failed/).waitFor();
      assert(recording.length > 0);
      assert(store.get("Alex").some((x) => x.page === 9));
      await click("Retry processing");
      const review = page.locator(".voiceReview");
      await review.waitFor();
      assert(!store.get("Alex").some((x) => x.title === "Finish slides"));
      await review
        .getByRole("button", { name: "Edit", exact: true })
        .first()
        .click();
      await review.getByLabel("Title", { exact: true }).fill("Polish slides");
      await click("Save edits");
      await review.getByText("Polish slides", { exact: true }).waitFor();
      await review
        .getByRole("button", { name: "Approve", exact: true })
        .first()
        .click();
      await review.getByText(/Approved · Open/).waitFor();
      await review.getByRole("button", { name: "Reject", exact: true }).click();

      await review.getByText("Rejected", { exact: true }).waitFor();
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          "Review width " + width,
        );
      }
      await click("Reprocess recording");
      await review
        .getByText("Additional Finish slides", { exact: true })
        .waitFor();
      page.once("dialog", (dialog) => dialog.accept());
      await click("Reject all");
      await review.getByText("Rejected", { exact: true }).nth(1).waitFor();
      await click("Reprocess recording");
      await review
        .getByText("Additional Finish slides", { exact: true })
        .waitFor();
      page.once("dialog", (dialog) => dialog.accept());
      await click("Approve all");
      await review
        .getByText(/Approved · Open/)
        .nth(1)
        .waitFor();
      console.log("Review layouts, reprocessing and bulk decisions passed");

      await board();
      await page.getByText("Polish slides", { exact: true }).waitFor();
      console.log(
        "Automatic upload, retained recording, retry, review, edit, approve and reject passed",
      );
      await page.reload();
      await page.getByText("Read chapter", { exact: true }).waitFor();
    } else {
      await board();
      await page.locator(".board").waitFor();
      assert.equal(
        await page.getByText("Read chapter", { exact: true }).count(),
        name === "Alex" ? 1 : 0,
      );
    }
    assert(
      !(await page.evaluate(() => JSON.stringify(localStorage))).includes(
        "fixturetest",
      ),
    );
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByText(name + "@example.test").waitFor();
    if (name === "Sam")
      assert.equal(
        await page.evaluate(() => sessionStorage.getItem("leak")),
        null,
      );
    await click(name === "Sam" ? "Switch Google account" : "Sign out");
    await page.getByRole("button", { name: "Continue with Google" }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Mock GIS and API · onboarding, streamed action, reload, logout and account switch passed",
  );
} finally {
  await browser.close();
}
