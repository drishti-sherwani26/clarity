import { academics } from "./academicRoutes";
import { review } from "./voice";
import { GeminiError } from "./gemini";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { Queue } from "bullmq";
import { z } from "zod";
import { owner } from "./auth";
import { fail, limit, redis } from "./config";
import { Entry, ProcessingJob, Workspace, AISuggestion } from "./models";
import { key, ownedEntry } from "./entries";
import {
  embed,
  enabled,
  intelligence,
  semantic,
  speech,
  spend,
  type DocumentPart,
} from "./providers";
import { storage } from "./storage";
export const queue =
  redis && enabled && speech
    ? new Queue("clarity", {
        connection: {
          ...redis,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        },
      })
    : null;
queue?.on("error", () => console.warn("Queue unavailable"));
const quota = rateLimit({
  windowMs: 3600000,
  limit,
  keyGenerator: (_, res) => String(owner(res)),
});
export const ai = Router();
ai.use(review);
ai.post(["/academics/capture", "/academics/ask", "/academics/plan"], quota);
ai.use(academics);
ai.post("/similar", quota, async (req, res) => {
  if (!semantic) throw fail(503);
  const userId = owner(res);
  await spend(userId);
  if (req.body.id !== undefined) {
    const row = await ownedEntry(userId, req.body.id);
    const vector = await embed(row.payload.title + " " + row.payload.body);
    await Entry.updateOne({ userId, _id: row._id }, { $set: { vector } });
    return res.sendStatus(204);
  }
  const query = await embed(z.string().min(1).max(300).parse(req.body.query));
  const rows = await Entry.find({ userId, vector: { $exists: true } })
    .select("key vector")
    .lean();
  function norm(v: number[]) {
    return Math.sqrt(v.reduce((sum, x) => sum + x * x, 0)) || 1;
  }
  res.json(
    rows
      .filter((v) => v.vector?.length === query.length)
      .map((v) => ({
        id: v.key,
        score:
          v.vector!.reduce((sum, x, i) => sum + x * query[i], 0) /
          (norm(v.vector!) * norm(query)),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8),
  );
});
const pending = new Set<string>();
ai.post("/assistant", quota, async (req, res) => {
  if (!enabled) throw new GeminiError("config");
  const userId = owner(res);
  const { query, page, today, id, history, requestId } = z
    .object({
      query: z.string().trim().min(1).max(3000),
      page: z.string().max(160),
      today: z.iso.date(),
      id: z.number().int().optional(),
      requestId: z.number().int().positive().optional(),
      history: z.number().int().optional(),
    })
    .strict()
    .parse(req.body);

  const chatId =
    requestId ?? Date.now() * 1000 + Math.floor(Math.random() * 1000);
  const lock = String(userId) + ":" + chatId;
  if (pending.has(lock)) throw fail(409);
  pending.add(lock);
  try {
    if (await Entry.exists({ userId, key: chatId })) throw fail(409);
    const workspace = await Workspace.findOne({ userId, space: 4 });
    if (!workspace) throw fail(409);
    const focus =
      id === undefined ? undefined : (await ownedEntry(userId, id)).payload;
    const previous =
      history === undefined
        ? undefined
        : (await ownedEntry(userId, history)).payload;
    if (previous && previous.page !== 11) throw fail(400);

    const turns = [];
    let parent = previous;
    const visited = new Set<number>();
    while (parent?.page === 11 && turns.length < 5 && !visited.has(parent.id)) {
      visited.add(parent.id);
      turns.unshift({
        question: parent.title,
        answer: parent.body.slice(0, 4000),
      });
      const prior = Number(parent.fields?.Previous);
      if (!Number.isSafeInteger(prior)) break;
      parent = (await Entry.findOne({ userId, key: prior, "payload.page": 11 }))
        ?.payload;
    }
    const base = {
      userId,
      "payload.archived": { $ne: true },
      "payload.page": { $in: [1, 2, 3, 4, 5, 6, 7, 9, 10] },
    };
    const [matches, recent, due, voiceItems] = await Promise.all([
      Entry.find({ ...base, $text: { $search: query.slice(0, 300) } })
        .select("payload")
        .limit(6)
        .lean(),
      Entry.find(base)
        .sort({ updatedAt: -1 })
        .limit(6)
        .select("payload")
        .lean(),
      Entry.find({
        ...base,
        "payload.date": { $gte: today },
        "payload.status": { $ne: 4 },
      })
        .sort({ "payload.date": 1 })
        .limit(12)
        .select("payload")
        .lean(),
      Entry.find({ ...base, "payload.fields.Recording": { $exists: true } })
        .sort({ updatedAt: -1 })
        .limit(12)
        .select("payload")
        .lean(),
    ]);
    let file: DocumentPart | undefined;
    if (focus?.file && [1, 10, 4].includes(focus.page)) {
      const blob = await storage.read(userId, focus.file);
      if (blob.type === "application/pdf" || blob.type.startsWith("image/")) {
        if (blob.size > 10000000) throw fail(413);
        file = {
          mimeType: blob.type,
          data: Buffer.from(await blob.arrayBuffer()).toString("base64"),
        };
      }
    }
    await spend(userId);
    const notes =
      focus?.page === 9
        ? await ProcessingJob.findOne({
            userId,
            entry_id: focus.id,
            state: "Ready",
          }).select("result.notes")
        : undefined;
    const seen = new Set<number>();
    const records = [...matches, ...due, ...voiceItems, ...recent]
      .filter((x) => {
        const k = (x.payload as { id?: number })?.id;
        if (typeof k !== "number" || seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map((x) => JSON.stringify(x.payload).slice(0, 1600));

    const latestRecording =
      !focus && /lecture|recording|transcript|seminar/i.test(query)
        ? await Entry.findOne({
            userId,
            kind: "Recording",
            "payload.archived": { $ne: true },
            ...(/lecture/i.test(query)
              ? { "payload.fields.Category": "Lecture" }
              : {}),
          })
            .sort({ createdAt: -1 })
            .select("_id")
        : null;
    const latest = latestRecording
      ? await ProcessingJob.findOne({
          userId,
          recording: latestRecording._id,
          state: "Ready",
        }).select("result.notes.summary")
      : null;
    const context = {
      today,
      page,
      selected: JSON.stringify(focus)?.slice(0, 40000),
      previous: turns,
      session: (notes ?? latest)?.result?.notes?.summary?.slice(0, 12000),
      records,
    };
    const streaming =
      req.accepts(["application/json", "application/x-ndjson"]) ===
      "application/x-ndjson";
    if (streaming) res.type("application/x-ndjson");
    const result = await intelligence.analyze(
      query,
      context,
      file,
      streaming
        ? (s) => {
            if (!res.destroyed) res.write(JSON.stringify({ text: s }) + "\n");
          }
        : undefined,
    );

    const payload = {
      id: chatId,
      page: 11,
      title: query,
      space: 4,
      body: result.summary,
      time: "",
      day: 0,
      status: 1,
      progress: 0,
      user: true,
      fields: {
        Analysis: JSON.stringify(result),
        ...(history !== undefined ? { Previous: String(history) } : {}),
      },
    };
    const record = {
      userId,
      key: chatId,
      workspace: workspace._id,
      kind: "AIConversation",
      payload,
    };
    const row = await Entry.create(record);
    if (result.actions.length)
      await AISuggestion.insertMany(
        result.actions.map((action, position) => ({
          userId,
          entry: row._id,
          title: action.title,
          position,
        })),
      );
    if (streaming) res.end(JSON.stringify({ result, chatId }) + "\n");
    else res.json({ ...result, chatId });
  } catch (e) {
    if (!res.headersSent) throw e;
    res.end(
      JSON.stringify({
        error:
          e instanceof GeminiError
            ? e.message
            : "Could not finish saving the response. Refresh your history.",
      }) + "\n",
    );
  } finally {
    pending.delete(lock);
  }
});
ai.get("/jobs", async (_, res) =>
  res.json(
    await ProcessingJob.find({ userId: owner(res) })
      .select("state entry_id progress result run failure")
      .lean(),
  ),
);
ai.post("/jobs/:id", quota, async (req, res) => {
  if (!enabled || !speech || (redis && !queue)) throw fail(503);
  const userId = owner(res),
    row = await ownedEntry(userId, req.params.id);
  if (!row.payload.file || row.payload.page !== 9) throw fail(400);
  const run = crypto.randomUUID(),
    entry_id = row.key;
  await ProcessingJob.findOneAndUpdate(
    {
      userId,
      entry_id,
      state: { $nin: ["Queued", "Transcribing", "Generating notes"] },
    },
    {
      $set: {
        recording: row._id,
        run,
        state: "Queued",
        progress: 0,
        failure: "",
        ...(!redis ? { localDue: new Date(), localAttempts: 0 } : {}),
      },
      ...(redis ? { $unset: { localDue: 1, localAttempts: 1 } } : {}),
    },
    { upsert: true },
  );
  try {
    if (!queue) return res.sendStatus(202);
    await queue.add(
      "session",
      { uid: String(userId), entry_id, run },
      {
        jobId: run,
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
  } catch {
    await ProcessingJob.updateOne(
      { userId, run },
      { $set: { state: "Failed" } },
    );
    throw fail(503);
  }
  res.sendStatus(202);
});
ai.delete("/jobs/:id", async (req, res) => {
  const job = await ProcessingJob.findOneAndUpdate(
    {
      userId: owner(res),
      entry_id: key.parse(req.params.id),
      state: { $in: ["Queued", "Transcribing", "Generating notes"] },
    },
    { $set: { state: "Cancelled", run: crypto.randomUUID() } },
  );
  if (!job) throw fail(404);
  res.sendStatus(204);
});

const providerErrors: import("express").ErrorRequestHandler = (
  e,
  _req,
  res,
  next,
) => {
  if (e instanceof GeminiError) res.status(e.status).json({ error: e.message });
  else next(e);
};
ai.use(providerErrors);
