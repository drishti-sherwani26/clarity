import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { join } from "node:path";
import type { TokenPayload } from "google-auth-library";
const proposals = [
  "Hackathon",
  "Task",
  "Event",
  "Learning",
  "Opportunity",
  "Project",
  "Personal",
  "Note",
  "Note",
].map((category, i) => ({
  category,
  title: "Voice " + i,
  date: "2027-02-10",
  time: "10:00",
  priority: "High",
  description: "Description",
  confidence: "Medium",
  intent: "Commitment",
  related: i === 1 ? "Voice 0" : "",
  details: [],
}));
const origin = "http://localhost:5174";
test(
  "MongoDB integration with two local Google identity fixtures",
  { timeout: 120000 },
  async (t) => {
    const mongo = await MongoMemoryServer.create({
      binary: {
        downloadDir: join(
          process.cwd(),
          "node_modules/.cache/mongodb-binaries",
        ),
      },
      instance: { ip: "127.0.0.1" },
    });
    t.after(async () => {
      await mongoose.disconnect();
      await mongo.stop();
    });
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri("clarity_test"),
      SESSION_SECRET: randomBytes(32).toString("hex"),
      VITE_GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_ID: "google-test",
      CLIENT_URL: origin,
      REDIS_URL: "",
      GEMINI_API_KEY: "test-only",
      GEMINI_MODEL: "fixture",
      AI_DAILY_LIMIT: "4",
      AI_HOURLY_LIMIT: "15",
      TRANSCRIPTION_API_KEY: "",
      TRANSCRIPTION_PROVIDER: "",
      FFMPEG_PATH: "",
      NODE_ENV: "test",
    });
    const { makeApp } = await import("../server/src/app");
    const { connect, Entry, ProcessingJob, TranscriptSegment, User } =
      await import("../server/src/models");
    const { processSession } = await import("../server/src/process");
    await connect(process.env.MONGODB_URI!);
    const app = makeApp(async (credential) => {
      const [sub, nonce] = credential.split(":");
      return {
        nonce,
        aud: sub === "wrong" ? "wrong" : "google-test",
        iss: "https://accounts.google.com",
        exp: Date.now() / 1000 + (sub === "expired" ? -60 : 3600),
        sub,
        email_verified: true,
        email: sub + "@example.test",
        name: sub,
      } as TokenPayload;
    });
    const server = app.listen(0, "127.0.0.1");
    t.after(() => server.close());
    await new Promise((r) => server.once("listening", r));
    const address = server.address();
    assert(address && typeof address !== "string");
    const base = "http://127.0.0.1:" + address.port;
    async function account(name: string) {
      let cookie = "",
        csrf = "";
      async function call(
        path: string,
        method = "GET",
        body?: unknown,
        expected = 200,
        override: Record<string, string> = {},
      ) {
        const r = await fetch(base + path, {
          method,
          headers: {
            Origin: origin,
            Cookie: cookie,
            "X-CSRF-Token": csrf,
            "Content-Type": Buffer.isBuffer(body)
              ? "application/octet-stream"
              : "application/json",
            ...override,
          },
          body: Buffer.isBuffer(body)
            ? new Uint8Array(body)
            : JSON.stringify(body),
        });
        const next = r.headers.get("set-cookie");
        if (next) {
          assert.match(next, /HttpOnly/i);
          assert.match(next, /SameSite=Lax/i);
          cookie = next.split(";")[0];
        }
        assert.equal(
          r.status,
          expected,
          method + " " + path + " got " + r.status,
        );
        return r;
      }
      const anonymous = await call("/auth/session");
      assert.match(anonymous.headers.get("cache-control") || "", /no-store/);
      const challenge = await anonymous.json();
      assert.equal(challenge.user, null);
      assert.ok(challenge.nonce && challenge.csrf);
      const repeated = await (await call("/auth/session")).json();
      assert.equal(repeated.nonce, challenge.nonce);
      assert.equal(repeated.csrf, challenge.csrf);
      csrf = challenge.csrf;
      assert(!challenge.user);
      await call("/auth/google", "POST", { credential: name + ":bad" }, 401);
      await call(
        "/auth/google",
        "POST",
        { credential: "wrong:" + challenge.nonce },
        401,
      );
      await call(
        "/auth/google",
        "POST",
        { credential: name + ":" + challenge.nonce },
        403,
        { "X-CSRF-Token": "bad" },
      );
      await call(
        "/auth/google",
        "POST",
        { credential: "expired:" + challenge.nonce },
        401,
      );
      const before = cookie;
      await call(
        "/auth/google",
        "POST",
        { credential: name + ":" + challenge.nonce },
        204,
      );
      assert.notEqual(cookie, before);
      const session = await (await call("/auth/session")).json();
      csrf = session.csrf;
      assert.equal(session.user.name, name);
      await call("/entries", "GET", undefined, 403, { "X-CSRF-Token": "bad" });
      return { call, uid: session.user.id };
    }
    assert.equal((await fetch(base + "/entries")).status, 401);
    const a = await account("alpha"),
      b = await account("beta");
    assert.notEqual(a.uid, b.uid);
    await t.test(
      "academic capture preview, scope and invalid AI ordering",
      async (ctx) => {
        const { academicProvider, academicResponse } =
          await import("../server/src/providers");
        const { empty, schedule } = await import("../src/lib/academic");
        const c = await account("gamma");
        const today = "2027-01-01";
        const fixture = {
          subject: "Private course",
          group: "Chapter",
          topic: "Introduction",
          minutes: 30,
        };
        const replies = [
          JSON.stringify({
            inventory: [{ subject: fixture.subject, topics: 1 }],
            rows: [fixture],
          }),
          { status: 400, message: "response schema too complex" },
          JSON.stringify({
            inventory: [{ subject: fixture.subject, topics: 1 }],
            rows: [
              fixture,
              {
                subject: "Private course",
                assessment: "Exam",
                date: "2027-02-01",
              },
            ],
          }),
          "Introduction",
          JSON.stringify({ order: [5], advice: "invalid" }),
        ];
        const requests: {
          config: Record<string, unknown>;
          contents: { parts: { text: string }[] }[];
        }[] = [];
        const sdk = {
          models: {
            generateContent: async (request: (typeof requests)[number]) => {
              requests.push(request);
              const response = replies.shift();
              if (typeof response !== "string") throw response;
              return { text: response };
            },
          },
        };
        ctx.mock.method(
          academicProvider,
          "respond",
          (...args: Parameters<typeof academicResponse>) =>
            academicResponse(
              args[0],
              args[1],
              args[2],
              args[3],
              args[4],
              sdk as never,
            ),
        );
        await c.call(
          "/academics/capture",
          "POST",
          Buffer.from("%PDF-1.4 preview"),
        );
        const input = {
          today,
          syllabus: "Private course: Chapter - Introduction. Exam 2027-02-01",
          hours: 1,
          current: "3",
          target: "4",
        };
        await c.call(
          "/academics/capture",
          "POST",
          { ...input, userId: a.uid },
          400,
        );
        const form = new FormData();
        form.set("input", JSON.stringify(input));
        const pdf = Buffer.from("%PDF-1.4 combined fixture");
        form.set(
          "file",
          new Blob([pdf], { type: "application/pdf" }),
          "outline.pdf",
        );
        const encoded = new Response(form);
        const preview = await (
          await c.call(
            "/academics/capture",
            "POST",
            Buffer.from(await encoded.arrayBuffer()),
            200,
            { "Content-Type": encoded.headers.get("content-type")! },
          )
        ).json();
        for (const request of requests.slice(1, 3)) {
          assert.deepEqual(request.contents[0].parts[1], {
            inlineData: {
              mimeType: "application/pdf",
              data: pdf.toString("base64"),
            },
          });
          assert.deepEqual(
            JSON.parse(request.contents[0].parts[0].text),
            input,
          );
        }
        assert.ok(requests[1].config.responseJsonSchema);
        assert.equal(requests[2].config.responseJsonSchema, undefined);
        assert.deepEqual(
          JSON.parse(requests[2].contents[0].parts[0].text),
          input,
        );
        assert.deepEqual(await (await c.call("/academics")).json(), empty);
        const draft = {
          ...empty,
          profile: { ...empty.profile, hours: "1" },
          rows: preview.rows,
        };
        draft.rows[0].topic = "Reviewed topic";
        const sessions = schedule(draft, today);
        assert.equal(sessions.length, 3);
        await c.call("/academics", "PUT", { ...draft, sessions });
        const saved = await (await c.call("/academics")).json();
        assert.deepEqual(saved.sessions, sessions);
        assert.equal(saved.rows[0].topic, "Reviewed topic");
        assert.deepEqual(await (await a.call("/academics")).json(), empty);
        await c.call(
          "/academics/ask",
          "POST",
          { today, question: "Next?", userId: b.uid },
          400,
        );
        const answer = await (
          await c.call("/academics/ask", "POST", { today, question: "Next?" })
        ).json();
        assert.equal(answer.answer, "Introduction");
        assert.equal(requests[3].config.responseJsonSchema, undefined);
        assert.deepEqual(
          JSON.parse(requests[3].contents[0].parts[0].text).rows,
          saved.rows,
        );
        await c.call("/academics/plan", "POST", { today, version: 1 }, 502);
        await c.call("/account", "DELETE", undefined, 204, {
          "X-Confirm": "DELETE",
        });
      },
    );
    await t.test("academic isolation, structures and stale edits", async () => {
      const { empty, blank, rank, schedule, goal } =
        await import("../src/lib/academic");
      const rows = ["Chapter", "Unit", "Module"].map((group) => ({
        ...blank(),
        subject: "Science",
        group,
        topic: "Motion",
      }));
      const data = {
        ...empty,
        profile: { ...empty.profile, periodType: "Quarter", hours: "1" },
        rows,
      };
      await a.call("/academics", "PUT", { ...data, userId: b.uid }, 400);
      await a.call("/academics", "PUT", data);
      await a.call("/academics", "PUT", data, 409);
      assert.deepEqual((await (await a.call("/academics")).json()).rows, rows);
      assert.deepEqual(await (await b.call("/academics")).json(), empty);
      await b.call("/academics", "PUT", {
        ...empty,
        profile: { ...empty.profile, periodType: "Annual" },
      });
      assert.equal(
        (await (await a.call("/export")).json()).academics.profile.periodType,
        "Quarter",
      );
      assert.equal(rank(data, "2027-01-01").length, 3);
      const sessions = schedule(data, "2027-01-01");
      for (const d of new Set(sessions.map((s) => s.date)))
        assert.ok(
          sessions
            .filter((s) => s.date === d)
            .reduce((n, s) => n + s.minutes, 0) <= 60,
        );
      const profile = {
        ...empty.profile,
        current: "3",
        target: "3.5",
        maximum: "4",
        earned: "24",
        remaining: "24",
      };
      assert.equal(goal(profile)?.required, undefined);
      assert.equal(goal({ ...profile, weighted: true })?.required, 4);
    });
    await t.test(
      "fresh accounts have five independent spaces and no entries",
      async () => {
        const first = await (await a.call("/export")).json(),
          second = await (await b.call("/export")).json();
        for (const [data, uid] of [
          [first, a.uid],
          [second, b.uid],
        ]) {
          assert.deepEqual(data.entries, []);
          assert.equal(data.workspaces.length, 5);
          for (const space of data.workspaces) assert.equal(space.userId, uid);
        }
        await b.call("/auth/logout", "POST", undefined, 403, {
          Origin: "https://untrusted.invalid",
        });
      },
    );
    const row = (id: number, page = 2) => ({
      id,
      page,
      title: "private schedule " + id,
      space: 4,
      body: "notes",
      status: 1,
      time: "",
      day: 0,
      progress: 0,
      user: true,
    });
    await t.test(
      "all modules, ownership, references, search and second-device reads",
      async () => {
        for (let page = 1; page <= 13; page++)
          if (page !== 9) await a.call("/entries", "PUT", row(page, page), 204);
        assert.equal((await (await b.call("/entries")).json()).length, 0);
        await b.call("/entries", "PUT", { ...row(40), userId: a.uid }, 400);
        await b.call(
          "/entries",
          "PUT",
          { ...row(40), fields: { Project: "7" } },
          404,
        );
        await a.call(
          "/entries",
          "PUT",
          { ...row(40), fields: { Project: "7", Note: "10" } },
          204,
        );
        await b.call("/entries/2", "DELETE", undefined, 404);
        await b.call("/entries", "PUT", { ...row(2), title: "beta" }, 204);
        assert.equal(
          (await (await b.call("/entries?q=private")).json()).length,
          0,
        );
        const device = await account("alpha");
        assert.equal(device.uid, a.uid);
        assert.equal(
          (await (await device.call("/entries?q=private")).json()).length,
          13,
        );
        const expired = await account("alpha");
        await mongoose.connection.db!.collection("sessions").deleteOne({
          "session.csrf": (await (await expired.call("/auth/session")).json())
            .csrf,
        });
        await expired.call("/entries", "GET", undefined, 401);
        await device.call("/auth/logout", "POST", undefined, 204);
        await device.call("/entries", "GET", undefined, 401);
        await a.call("/entries", "PUT", { ...row(1), page: 2 }, 204);
        assert.equal(
          (await Entry.findOne({ userId: a.uid, key: 1 }))?.get("kind"),
          "Task",
        );
        await a.call(
          "/entries",
          "PUT",
          { ...row(2), fields: { $bad: "value" } },
          400,
        );
      },
    );
    await t.test(
      "GridFS, protected playback, job isolation, retry and deletion",
      async () => {
        await a.call(
          "/files",
          "POST",
          Buffer.from("<script>alert(1)</script>"),
          415,
        );
        const bytes = Buffer.from("RIFF0000WAVEtest-header-only");
        const { file } = await (await a.call("/files", "POST", bytes)).json();
        const other = await (await b.call("/academics")).json();
        const pdf = Buffer.from("%PDF-1.4 private document");
        const doc = await (await a.call("/files", "POST", pdf)).json();
        const mine = await (await a.call("/academics")).json();
        const documents = [{ file: doc.file, name: "outline.pdf" }];
        await a.call("/academics", "PUT", { ...mine, documents });
        await b.call("/academics", "PUT", { ...other, documents }, 404);
        await b.call("/files/" + doc.file, "GET", undefined, 404);
        await b.call(
          "/academics",
          "PUT",
          { ...other, documents: [{ file, name: "private" }] },
          404,
        );
        assert.deepEqual(
          Buffer.from(await (await a.call("/files/" + file)).arrayBuffer()),
          bytes,
        );
        await b.call("/files/" + file, "GET", undefined, 404);
        await b.call("/entries", "PUT", { ...row(91, 9), file }, 404);
        await a.call(
          "/entries",
          "PUT",
          { ...row(13, 13), fields: { Timezone: "Asia/Kolkata" } },
          204,
        );
        await a.call(
          "/entries",
          "PUT",
          { ...row(91, 9), file, fields: { Captured: "2027-02-10T22:00:00Z" } },
          204,
        );
        const recording = (await Entry.findOne({ userId: a.uid, key: 91 }))!
          ._id;

        const { takeLocalJob } = await import("../server/src/localWorker");
        const health = await (await a.call("/health")).json();
        assert.equal(health.processing, true);
        assert.equal(health.processingQueue, "mongodb");
        assert.equal(health.speechProvider, "gemini");
        await b.call("/jobs/91", "POST", undefined, 404);
        await a.call("/jobs/91", "POST", undefined, 202);
        await a.call("/jobs/91", "POST", undefined, 409);
        await a.call("/jobs/91", "DELETE", undefined, 204);
        assert.equal(await takeLocalJob(), false);
        await a.call("/jobs/91", "POST", undefined, 202);
        const queued = await ProcessingJob.findOne({
          userId: a.uid,
          recording,
        });
        assert.ok(queued?.localDue);
        const run = queued.run,
          data = { uid: a.uid, entry_id: 91, run };
        await ProcessingJob.create({
          userId: b.uid,
          recording: new mongoose.Types.ObjectId(),
          entry_id: 999,
          run: crypto.randomUUID(),
          localDue: new Date(0),
          state: "Queued",
        });
        assert.equal(await takeLocalJob(), true);
        const retry = await ProcessingJob.findOne({
          userId: b.uid,
          entry_id: 999,
        });
        assert.equal(retry?.localAttempts, 1);
        assert.equal(retry?.state, "Queued");
        assert.ok(retry?.localDue && retry.localDue.getTime() > Date.now());
        await ProcessingJob.deleteOne({ userId: b.uid, entry_id: 999 });

        await assert.rejects(processSession({ ...data, uid: b.uid }, true));
        let calls = 0;
        const voice = {
          transcribe: async () => {
            calls++;
            return [{ start: 0, end: 1, text: "test fixture" }];
          },
        };
        await assert.rejects(
          processSession(data, false, voice, {
            analyze: async () => {
              throw Error("provider unavailable");
            },
          }),
        );
        assert.equal(
          (await (await a.call("/jobs")).json())[0].result.segments.length,
          1,
        );
        let prompt = "";
        const classifier = {
          analyze: async (query: string) => {
            prompt = query;
            return {
              title: "fixture",
              summary: "sample",
              tags: [],
              actions: [],
              requirements: [],
              recommendations: [],
              category: "test",
              suggestions: [
                ...proposals,
                proposals[0],
              ] as import("../server/src/voiceSchema").Suggestion[],
            };
          },
        };
        await processSession(data, true, voice, classifier);
        assert.match(prompt, /2027-02-11 03:30:00.*Asia\/Kolkata/);
        assert.equal(calls, 1);
        assert.equal((await (await a.call("/jobs")).json())[0].state, "Ready");
        assert.deepEqual(await (await b.call("/jobs")).json(), []);

        const ready = (await (await a.call("/jobs")).json())[0];
        assert.equal(ready.result.suggestions.length, 9);
        assert.equal(
          await Entry.countDocuments({
            userId: a.uid,
            "payload.fields.Recording": "91",
          }),
          0,
        );
        const decision = { run, index: 0, action: "approve" };
        await b.call("/jobs/91", "PATCH", decision, 404);
        await a.call("/jobs/91", "PATCH", { ...decision, userId: b.uid }, 400);
        await a.call(
          "/jobs/91",
          "PATCH",
          { ...decision, run: crypto.randomUUID() },
          404,
        );
        await a.call(
          "/jobs/91",
          "PATCH",
          {
            ...decision,
            action: "edit",
            edit: { ...proposals[0], userId: b.uid },
          },
          400,
        );
        await a.call(
          "/jobs/91",
          "PATCH",
          {
            ...decision,
            action: "edit",
            edit: { ...proposals[0], title: "Edited hackathon" },
          },
          204,
        );
        await a.call(
          "/jobs/91",
          "PATCH",
          { ...decision, index: 8, action: "reject" },
          204,
        );
        await a.call("/jobs/91", "PATCH", { ...decision, index: 8 }, 409);
        await a.call("/jobs/91", "PATCH", decision, 409);
        let parent = 0;
        for (const [index, page] of [6, 2, 3, 4, 5, 7, 8, 10].entries()) {
          const saved = await (
            await a.call("/jobs/91", "PATCH", {
              ...decision,
              index,
              revision: index === 0 ? 1 : 0,
            })
          ).json();
          assert.equal(saved.page, page);
          assert.equal(saved.fields.Recording, "91");
          if (!index) {
            parent = saved.id;
            assert.equal(saved.title, "Edited hackathon");
          }
          if (index === 1) assert.equal(saved.fields.Related, String(parent));
        }
        await a.call("/jobs/91", "PATCH", decision, 409);
        assert.equal(
          await Entry.countDocuments({
            userId: a.uid,
            "payload.fields.Recording": "91",
          }),
          8,
        );
        assert.equal(
          await Entry.countDocuments({
            userId: b.uid,
            "payload.fields.Recording": "91",
          }),
          0,
        );

        const again = { ...data, run: crypto.randomUUID() };
        await ProcessingJob.updateOne(
          { userId: a.uid, recording },
          { $set: { run: again.run, state: "Queued" } },
        );
        await processSession(again, true, voice, classifier);
        assert.equal(calls, 1);
        const repeated = (await (await a.call("/jobs")).json())[0];
        assert.equal(repeated.result.review[0].state, "approved");
        assert.equal(repeated.result.review[8].state, "rejected");
        await a.call("/jobs/91", "PATCH", { ...decision, run: again.run }, 409);
        await b.call("/jobs/91", "DELETE", undefined, 404);
        await a.call("/entries/91", "DELETE", undefined, 204);
        await a.call("/files/" + file, "GET", undefined, 404);
        assert.equal(
          await TranscriptSegment.countDocuments({ userId: a.uid }),
          0,
        );
        assert.deepEqual(await (await a.call("/jobs")).json(), []);
      },
    );
    await t.test(
      "AI retrieval excludes other accounts and enforces budget",
      async () => {
        const { intelligence } = await import("../server/src/providers");
        const contexts: unknown[] = [];
        t.mock.method(
          intelligence,
          "analyze",
          async (
            _query: string,
            context: unknown,
            _file: unknown,
            partial?: (s: string) => void,
          ) => {
            contexts.push(context);
            partial?.("fix");
            return {
              summary: "fixture",
              title: "demo",
              category: "notes",
              requirements: [],
              tags: [],
              actions: [],
              recommendations: [],
            };
          },
        );
        const body = {
          today: "2026-01-01",
          page: "/",
          query: "private schedule",
        };
        await b.call("/assistant", "POST", { ...body, id: 7 }, 404);
        await b.call("/assistant", "POST", { ...body, userId: a.uid }, 400);
        await b.call(
          "/entries",
          "PUT",
          { ...row(90, 11), fields: { Previous: "11" } },
          404,
        );
        assert.equal(contexts.length, 0);

        const turn = { ...body, requestId: 111 };
        const stream = await b.call("/assistant", "POST", turn, 200, {
          Accept: "application/x-ndjson",
        });
        assert.match(await stream.text(), /"text":"fix"/);
        await b.call("/assistant", "POST", turn, 409);
        await a.call("/assistant", "POST", { ...body, history: 111 }, 404);
        for (let i = 0; i < 3; i++)
          await b.call("/assistant", "POST", { ...body, history: 111 });
        assert(JSON.stringify(contexts[1]).includes("fixture"));
        assert.equal(
          await Entry.countDocuments({ userId: b.uid, kind: "AIConversation" }),
          4,
        );
        assert.equal(
          await Entry.countDocuments({
            userId: a.uid,
            key: 111,
            kind: "AIConversation",
          }),
          0,
        );

        assert(!JSON.stringify(contexts).includes("private schedule 7"));
        assert(JSON.stringify(contexts).includes("beta"));
        await b.call("/assistant", "POST", body, 429);
      },
    );
    await t.test(
      "export, destructive confirmation and account deletion",
      async () => {
        assert.equal(
          (await (await b.call("/export")).json()).entries.length,
          5,
        );
        await b.call("/account", "DELETE", undefined, 400);
        await b.call("/account", "DELETE", undefined, 204, {
          "X-Confirm": "DELETE",
        });
        const { Academic } = await import("../server/src/models");
        assert.equal(await Academic.countDocuments({ userId: b.uid }), 0);
        assert.equal(await Academic.countDocuments({ userId: a.uid }), 1);
        assert.equal(await User.countDocuments(), 1);
        assert.equal(await Entry.countDocuments({ userId: b.uid }), 0);
        assert(await Entry.exists({ userId: a.uid }));
      },
    );
  },
);

test("Gemini model validation, structured streaming, retry and safe failures", async () => {
  const { createIntelligence } = await import("../server/src/providers");
  const result = {
    summary: "Study",
    title: "Today",
    category: "Learning",
    tags: [],
    requirements: [],
    recommendations: [],
    actions: [],
  };
  const models = {
    get: async () => ({ supportedActions: ["generateContent"] }),
    generateContent: async () => ({ text: JSON.stringify(result) }),
    generateContentStream: async function* () {
      yield { text: '{"summary":"Stu' };
      yield { text: JSON.stringify(result).slice(15) };
    },
  };
  const client = { models } as unknown as import("@google/genai").GoogleGenAI;
  const run = (sdk = client) =>
    createIntelligence(sdk, "models/fixture").analyze("plan", {});
  await assert.rejects(
    createIntelligence(null, "fixture").analyze("plan", {}),
    { reason: "config" },
  );
  assert.deepEqual(await run(), result);
  const preview: string[] = [];
  await createIntelligence(client, "fixture").analyze(
    "plan",
    {},
    undefined,
    (x) => preview.push(x),
  );
  assert.deepEqual(preview, ["Stu", "Study"]);

  const session = {
    ...result,
    topics: [],
    highlights: [],
    concepts: [],
    minutes: [],
    decisions: [],
    resources: [],
    questions: [],
    flashcards: [],
    suggestions: proposals,
  };
  const classify = () =>
    createIntelligence(client, "fixture").analyze("classify", [
      { text: "register for the hackathon" },
    ]);
  models.generateContent = async () => ({ text: JSON.stringify(session) });
  assert.deepEqual((await classify()).suggestions, proposals);
  for (const invalid of [
    { category: "Task" },
    { ...proposals[0], date: "2027-02-31" },
    { ...proposals[0], userId: "other" },
  ]) {
    models.generateContent = async () => ({
      text: JSON.stringify({ ...session, suggestions: [invalid] }),
    });
    await assert.rejects(classify(), { reason: "output" });
  }
  let calls = 0;
  models.generateContent = async () => {
    if (!calls++) throw { status: 503 };
    return { text: JSON.stringify(result) };
  };
  await run();
  assert.equal(calls, 2);
  models.generateContent = async () => ({ text: "{}" });
  await assert.rejects(run(), { reason: "output" });
  for (const [status, reason] of [
    [403, "key"],
    [429, "quota"],
    [504, "timeout"],
    [404, "model"],
  ]) {
    models.get = async () => {
      throw { status, message: "hidden marker" };
    };
    await assert.rejects(
      run(),
      (err: Error & { reason: string }) =>
        err.reason === reason && !err.message.includes("hidden marker"),
    );
  }
  models.get = async () => ({ supportedActions: ["embedContent"] });
  await assert.rejects(run(), { reason: "model" });
});

test("academic schedules handle deadlines, revision and grading without inferred weights", async () => {
  const { empty, blank, rank, goal, schedule, planner } =
    await import("../src/lib/academic");
  const today = "2027-04-01";
  const revision = {
    ...blank(),
    subject: "Biology",
    code: "B1",
    group: "Module",
    topic: "Cells",
    status: "Needs Revision" as const,
  };
  const exam = {
    ...blank(),
    subject: "Life science",
    code: "B1",
    assessment: "Practical",
    date: "2027-04-02",
  };
  const completed = {
    ...blank(),
    subject: "Math",
    topic: "Sets",
    status: "Completed" as const,
  };
  const later = {
    ...blank(),
    subject: "Geometry",
    topic: "Lines",
    priority: "5" as const,
  };
  const p = {
    ...empty,
    profile: { ...empty.profile, hours: "1", periodType: "Trimester" },
    rows: [completed, later, exam, revision],
  };
  const ranked = rank(p, today);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].due, exam.date);
  assert.doesNotMatch(ranked[0].reason, /frequency|weight/);
  const plan = schedule(p, today, [later.id, revision.id]);
  const first = plan.filter((s) => s.item === revision.id);
  assert.deepEqual(
    first.map((s) => s.kind),
    ["Practice", "Revision"],
  );
  assert(first.every((s) => s.date === today));
  assert(!plan.some((s) => s.item === completed.id));
  assert(
    !planner.safeParse({
      ...p,
      sessions: [{ ...first[0], item: crypto.randomUUID() }],
    }).success,
  );
  assert.equal(
    goal({
      ...p.profile,
      goal: "Percentage",
      current: "72",
      target: "90",
      maximum: "100",
    })?.progress,
    80,
  );
  assert.equal(
    goal({ ...p.profile, goal: "Letter grade", current: "B", target: "A" }),
    undefined,
  );
  assert.equal(
    goal({
      ...p.profile,
      goal: "Custom",
      minimum: "1",
      current: "3",
      target: "5",
      maximum: "5",
    })?.progress,
    50,
  );
});

test("offline syllabus recovery preserves six subjects and every topic", async (t) => {
  process.env.GEMINI_MODEL = "fixture";
  const { academicProvider, academicResponse } =
    await import("../server/src/providers");
  const { extractSyllabus, splitSyllabus } =
    await import("../server/src/syllabus");
  const { GeminiError } = await import("../server/src/gemini");
  const names = [
    "Mathematics",
    "History",
    "Chemistry",
    "Design",
    "Literature",
    "Economics",
  ];
  const groups = names.map((subject) =>
    Array.from({ length: 90 }, (_, i) => ({
      subject,
      group: "Unit " + (1 + Math.floor(i / 15)),
      topic: subject + " topic " + (i + 1),
    })),
  );
  const inputs = groups.map(
    (group, i) =>
      "Subject " +
      (i + 1) +
      ": " +
      names[i] +
      "\n" +
      group.map((r) => r.group + " - " + r.topic).join("\n") +
      "\n",
  );
  const input = {
    today: "2027-01-01",
    hours: 2,
    current: "",
    target: "",
    syllabus: inputs.join(""),
  };
  assert.deepEqual(splitSyllabus(input.syllabus), inputs);
  const longText = Array.from(
    { length: 10 },
    (_, i) => "Module " + i + "\n" + "Course material. ".repeat(280),
  ).join("\n");
  const chunks = splitSyllabus(longText);
  assert.equal(chunks.join(""), longText);
  assert(chunks.every((c) => c.length <= 12000));
  function response(value: unknown, finishReason = "STOP") {
    const json = typeof value === "string" ? value : JSON.stringify(value);
    return {
      candidates: [
        {
          finishReason,
          content: {
            parts: [
              { thought: true, text: "ignore" },
              { text: json.slice(0, 9) },
              { text: json.slice(9) },
            ],
          },
        },
      ],
    };
  }
  const output = (i: number) => ({
    inventory: [{ subject: names[i], topics: groups[i].length }],
    rows: groups[i],
  });
  const pending: unknown[] = [];
  let charges = 0;
  const charge = async () => {
    charges++;
  };
  const sdk = {
    models: {
      generateContent: async ({
        config,
        contents,
      }: {
        config: Record<string, unknown>;
        contents: { parts: { text: string }[] }[];
      }) => {
        assert.equal(config.maxOutputTokens, 65536);
        assert.equal(config.responseMimeType, "application/json");
        assert.ok(config.responseJsonSchema);
        const request = JSON.parse(contents[0].parts[0].text);
        if (pending.length) return pending.shift();
        const i = inputs.indexOf(request.syllabus);
        assert(i >= 0);
        return response(output(i));
      },
    },
  };
  t.mock.method(
    academicProvider,
    "respond",
    (...args: Parameters<typeof academicResponse>) =>
      academicResponse(
        args[0],
        args[1],
        args[2],
        args[3],
        args[4],
        sdk as never,
      ),
  );
  const all = await extractSyllabus(input, undefined, charge);
  assert.equal(charges, 6);
  assert.deepEqual(
    all.rows.map(({ subject, group, topic }) => ({ subject, group, topic })),
    groups.flat(),
  );
  assert.equal(new Set(all.rows.map((r) => r.id)).size, 540);
  const small = { ...input, syllabus: "Math" };
  const one = {
    inventory: [{ subject: "Math", topics: 1 }],
    rows: [
      {
        subject: "Math",
        topic: "Algebra",
        minutes: "30",
        marks: 10,
        weight: null,
      },
    ],
  };
  for (const bad of [
    response(output(0), "MAX_TOKENS"),
    response('{"rows":['),
    response({ ...one, inventory: [{ subject: "Math", topics: 2 }] }),
    { candidates: [] },
    response({ ...one, rows: [{ subject: "Math", date: "invalid" }] }),
  ]) {
    pending.push(bad, response(one));
    const result = await extractSyllabus(small, undefined, charge);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].topic, "Algebra");
    assert.equal(result.rows[0].marks, "10");
  }
  pending.push(
    response(output(0), "MAX_TOKENS"),
    response({
      sections: names.map((range, i) => ({ range, topics: groups[i].length })),
    }),
    ...groups.map((_, i) => response(output(i))),
  );
  const pdf = await extractSyllabus(
    undefined,
    { mimeType: "application/pdf", data: "fixture" },
    charge,
  );
  assert.deepEqual(
    pdf.rows.map((r) => r.topic),
    groups.flat().map((r) => r.topic),
  );
  pending.push(response(output(0)), response("{"), response("{"));
  await assert.rejects(
    extractSyllabus(
      { ...input, syllabus: "Subject: A\nOne\nSubject: B\nTwo" },
      undefined,
      charge,
    ),
    (e) => e instanceof GeminiError && e.reason === "malformed",
  );
  pending.push(response({}, "SAFETY"));
  await assert.rejects(
    extractSyllabus(input, undefined, charge),
    (e) => e instanceof GeminiError && e.reason === "blocked",
  );
  assert.equal(pending.length, 0);
});
