import {disconnect as disconnectNotion} from "./notionAuth";
import { Router } from "express";
import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { entry, fail } from "./config";
import { owner, end } from "./auth";
import {
  Attachment,NotionExport,
  Workspace,
  Entry,
  kinds,
  AISuggestion,
  ProcessingJob,
  TranscriptSegment,
  User,
  Usage,
  type Owner,
} from "./models";
import { schema } from "./providers";
import { storage } from "./storage";
import { Academic, academicData } from "./academic";
export const entries = Router();
export const key = z.coerce.number().int().nonnegative();
export async function ownedEntry(userId: Owner, id: unknown) {
  const row = await Entry.findOne({ userId, key: key.parse(id) });
  if (!row) throw fail(404);
  return row;
}
entries.get("/entries", async (req, res) => {
  const userId = owner(res),
    offset = key.parse(req.query.offset || 0);
  const search = req.query.q
    ? { $text: { $search: z.string().max(300).parse(req.query.q) } }
    : {};
  const rows = await Entry.find({ userId, ...search })
    .sort({ updatedAt: -1, _id: -1 })
    .skip(offset)
    .limit(200)
    .select("payload")
    .lean();
  res.json(rows.map((v) => v.payload));
});
entries.put("/entries", async (req, res) => {
  const userId = owner(res),
    payload = entry.parse(req.body),
    fields = payload.fields || {};
  const existing = await Entry.findOne({ userId, key: payload.id });
  if (
    existing &&
    existing.payload.page !== payload.page &&
    existing.payload.page !== 1
  )
    throw fail(409);
  if (payload.page === 13 && fields.Timezone) {
    try {
      Intl.DateTimeFormat("en", { timeZone: fields.Timezone });
    } catch {
      throw fail(400);
    }
  }
  if (payload.page === 11 && fields.Analysis) {
    try {
      schema.parse(JSON.parse(fields.Analysis));
    } catch {
      throw fail(400);
    }
  }
  const workspace = await Workspace.findOne({ userId, space: payload.space });
  if (!workspace) throw fail(400);
  const links = [];
  for (const [field, page] of Object.entries({
    Previous: 11,
    Project: 7,
    Note: 10,
    Recording: 9,
    Dependency: 2,
    Related: 0,
  })) {
    if (!fields[field]) continue;
    const target = await ownedEntry(userId, fields[field]);
    if (target.key === payload.id || (page && target.payload.page !== page))
      throw fail(400);
    links.push(target._id);
  }
  const file = payload.file
    ? await Attachment.findOne({ userId, file: payload.file })
    : null;
  if (payload.file && !file) throw fail(404);
  if (existing?.payload.file && existing.payload.file !== payload.file)
    throw fail(409);
  if (payload.page === 9 && !file?.mime.startsWith("audio/")) throw fail(415);
  if (payload.page === 13 && file && !file.mime.startsWith("image/"))
    throw fail(415);
  const kind =
    payload.page === 8
      ? fields.Type === "Habit"
        ? "Habit"
        : ["Journal", "Weekly reflection"].includes(fields.Type)
          ? "JournalEntry"
          : "PersonalGoal"
      : kinds[payload.page];
  const row = await Entry.findOneAndUpdate(
    { userId, key: payload.id },
    {
      $set: {
        workspace: workspace._id,
        links,
        payload,
        kind,
        ...(file ? { attachment: file._id } : {}),
      },
      ...(existing && existing.payload.body !== payload.body
        ? { $unset: { vector: 1 } }
        : {}),
    },
    {
      upsert: true,
      returnDocument: "after",
      runValidators: true,
      overwriteDiscriminatorKey: true,
    },
  );
  if (payload.page === 11 && fields.Analysis) {
    const a = schema.parse(JSON.parse(fields.Analysis));
    await AISuggestion.deleteMany({ userId, entry: row._id });
    if (a.actions.length)
      await AISuggestion.insertMany(
        a.actions.map((x, position) => ({
          userId,
          entry: row._id,
          title: x.title,
          position,
        })),
      );
  }
  res.sendStatus(204);
});
entries.delete("/entries/:id", async (req, res) => {
  const userId = owner(res),
    row = await ownedEntry(userId, req.params.id);
  if (row.payload.page === 13) throw fail(400);
  if (row.payload.page === 9) {
    await ProcessingJob.deleteMany({ userId, recording: row._id });
    await TranscriptSegment.deleteMany({ userId, recording: row._id });
  }
  await AISuggestion.deleteMany({ userId, entry: row._id });
  await Entry.updateMany(
    { userId, links: row._id },
    { $pull: { links: row._id } },
  );
  for (const ref of [
    "Previous",
    "Project",
    "Note",
    "Related",
    "Dependency",
    "Recording",
  ]) {
    const field = "payload.fields." + ref;
    await Entry.updateMany(
      { userId, [field]: String(row.key) },
      { $unset: { [field]: 1 } },
    );
  }
  if (row.payload.file) await storage.remove(userId, row.payload.file);
  await NotionExport.deleteMany({userId,entry:row._id});await Entry.deleteOne({ userId, _id: row._id });
  res.sendStatus(204);
});
entries.post(
  "/files",
  express.raw({ type: "application/octet-stream", limit: "50mb" }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw fail(415);
    res.json({ file: await storage.write(owner(res), req.body) });
  },
);
entries.get("/files/:file", async (req, res) => {
  const blob = await storage.read(owner(res), z.uuid().parse(req.params.file));
  res
    .set("Content-Disposition", "attachment")
    .type(blob.type)
    .send(Buffer.from(await blob.arrayBuffer()));
});
entries.get("/export", async (_, res) => {
  const userId = owner(res);
  res.json({
    entries: (await Entry.find({ userId }).select("payload").lean()).map(
      (v) => v.payload,
    ),
    jobs: await ProcessingJob.find({ userId }).lean(),
    academics: await academicData(userId),
    files: await Attachment.find({ userId }).select("file size mime").lean(),
    workspaces: await Workspace.find({ userId }).lean(),
  });
});
entries.delete("/account", async (req, res) => {
  if (req.get("X-Confirm") !== "DELETE") throw fail(400);
  const userId = owner(res);
  await User.updateOne({ _id: userId }, { $set: { deleting: true } });
  try {
    await disconnectNotion(userId);await NotionExport.deleteMany({userId});await ProcessingJob.deleteMany({ userId });
    for await (const row of Attachment.find({ userId }).cursor())
      await storage.remove(userId, row.file);
    await Promise.all([
      Academic.deleteMany({userId}),
      Entry.deleteMany({ userId }),
      TranscriptSegment.deleteMany({ userId }),
      Workspace.deleteMany({ userId }),
      AISuggestion.deleteMany({ userId }),
      Usage.deleteMany({ userId }),
    ]);
    await mongoose.connection
      .db!.collection("sessions")
      .deleteMany({ "session.userId": String(userId) });
    await User.deleteOne({ _id: userId });
  } catch (e) {
    await User.updateOne({ _id: userId }, { $unset: { deleting: 1 } });
    throw e;
  }
  await end(req, res);
});
