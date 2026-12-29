import express, { Router } from "express";
import { z } from "zod";
import { Academic, academicData } from "./academic";
import { owner } from "./auth";
import { Attachment } from "./models";
import { fail, mime } from "./config";
import { academicProvider, enabled, spend } from "./providers";
import { extractSyllabus } from "./syllabus";
import { planner, rank } from "../../src/lib/academic";
export const academics = Router();
academics.get("/academics", async (_, res) =>
  res.json(await academicData(owner(res))),
);
academics.put("/academics", async (req, res) => {
  const userId = owner(res),
    data = planner.parse(req.body),
    version = data.version;
  const files = data.documents.map((d) => d.file);
  if (
    files.length &&
    (await Attachment.countDocuments({
      userId,
      file: { $in: files },
      mime: { $in: ["application/pdf", "image/jpeg", "image/png"] },
    })) !== files.length
  )
    throw fail(404);
  data.version++;
  const result = await Academic.updateOne(
    { userId, version },
    { $set: { data, version: data.version } },
    { upsert: version === 0 },
  );
  if (!result.matchedCount && !result.upsertedCount) throw fail(409);
  res.json(data);
});
const captureInput = z.strictObject({
  syllabus: z.string().trim().max(120000),
  hours: z.number().positive().max(24),
  current: z.string().max(300),
  target: z.string().max(300),
  today: z.iso.date(),
});
async function readCapture(body: unknown, type: string) {
  if (type.toLowerCase().startsWith("multipart/form-data")) {
    if (!Buffer.isBuffer(body)) throw fail(400);
    const form = await new Response(new Uint8Array(body), {
      headers: { "Content-Type": type },
    })
      .formData()
      .catch(() => {
        throw fail(400);
      });
    const input = form.get("input"),
      file = form.get("file");
    if (
      typeof input !== "string" ||
      !(file instanceof File) ||
      Array.from(form.keys()).length !== 2
    )
      throw fail(400);
    if (file.size > 14 * 1024 * 1024) throw fail(413);
    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch {
      throw fail(400);
    }
    return {
      pasted: captureInput.parse(parsed),
      data: Buffer.from(await file.arrayBuffer()),
    };
  }
  if (Buffer.isBuffer(body)) return { pasted: undefined, data: body };
  const pasted = captureInput.parse(body);
  if (!pasted.syllabus) throw fail(400);
  return { pasted, data: undefined };
}
academics.post(
  "/academics/capture",
  express.raw({ type: "application/octet-stream", limit: "14mb" }),
  express.raw({ type: "multipart/form-data", limit: "15mb" }),
  async (req, res) => {
    const { pasted, data } = await readCapture(
      req.body,
      req.get("Content-Type") || "",
    );
    const mimeType = data && mime(data);
    if (
      data &&
      (data.length < 12 ||
        !mimeType ||
        !["application/pdf", "image/jpeg", "image/png"].includes(mimeType))
    )
      throw fail(415);
    if (!enabled) throw fail(503);
    const userId = owner(res);
    const file =
      data && mimeType
        ? { mimeType, data: data.toString("base64") }
        : undefined;
    res.json(await extractSyllabus(pasted, file, () => spend(userId)));
  },
);
academics.post("/academics/ask", async (req, res) => {
  const userId = owner(res),
    request = z
      .strictObject({
        question: z.string().trim().min(1).max(1500),
        today: z.iso.date(),
      })
      .parse(req.body);
  if (!enabled) throw fail(503);
  const data = await academicData(userId);
  await spend(userId);
  res.json(
    await academicProvider.respond(
      z.strictObject({ answer: z.string().min(1).max(12000) }),
      "Answer the academic question using only the supplied planner. Say when data is missing. Suggest plans as advice only. Never claim to change records.",
      {
        ...request,
        profile: data.profile,
        rows: data.rows,
        sessions: data.sessions,
        next: rank(data, request.today).slice(0, 5),
      },
      undefined,
      "answer",
    ),
  );
});
academics.post("/academics/plan", async (req, res) => {
  const userId = owner(res);
  const { version, today } = z
    .strictObject({ version: z.int(), today: z.iso.date() })
    .parse(req.body);
  const data = await academicData(userId);
  if (version !== data.version) throw fail(409);
  const tasks = rank(data, today);
  if (!tasks.length || !Number(data.profile.hours)) throw fail(400);
  if (!enabled) throw fail(503);
  await spend(userId);
  const result = await academicProvider.respond(
    z.strictObject({
      order: z.array(z.int()).max(1500),
      advice: z.string().max(2000),
    }),
    "Suggest a study sequence for all listed topics. Return their zero-based indexes once each in priority order, considering prerequisites, confidence, difficulty, frequency, daily hours, workload, stated preferences and assessments. The scheduler will enforce earlier deadlines first. Explain your strategy briefly in advice.",
    {
      today,
      hours: data.profile.hours,
      topics: tasks.map(({ r, due, minutes, score }, index) => ({
        index,
        ...r,
        due,
        minutes,
        score,
      })),
    },
  );
  if (
    new Set(result.order).size !== tasks.length ||
    result.order.length !== tasks.length ||
    result.order.some((i) => !tasks[i])
  )
    throw fail(502);
  res.json({
    order: result.order.map((i) => tasks[i].r.id),
    advice: result.advice,
  });
});
