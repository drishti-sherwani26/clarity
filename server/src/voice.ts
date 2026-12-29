import { z } from "zod";
import { Router } from "express";
import { entry, fail } from "./config";
import { owner } from "./auth";
import { Entry, ProcessingJob, Workspace, kinds } from "./models";
import { randomInt } from "node:crypto";
import { suggestion, source, canonical, type Suggestion } from "./voiceSchema";

const destinations = {
  Task: 2,
  Event: 3,
  Learning: 4,
  Opportunity: 5,
  Hackathon: 6,
  Project: 7,
  Personal: 8,
  Note: 10,
};
export const review = Router();
review.patch("/jobs/:id", async (req, res) => {
  const userId = owner(res),
    entry_id = z.coerce.number().int().parse(req.params.id);
  const { run, index, action, edit, revision } = z
    .strictObject({
      run: z.uuid(),
      revision: z.number().int().nonnegative().default(0),
      index: z.number().int().min(0).max(5000),
      action: z.enum(["approve", "reject", "edit"]),
      edit: suggestion.optional(),
    })
    .parse(req.body);
  const filter = { userId, entry_id, run, state: "Ready" as const };
  const job = await ProcessingJob.findOne(filter);
  if (!job) throw fail(404);
  const proposals: Suggestion[] = job.result?.suggestions ?? [];
  const original = proposals[index];
  if (!original) throw fail(404);
  const token = source(entry_id, original);
  const path = "result.review." + index;
  const current = job.result.review?.[index];
  if ((current?.revision ?? 0) !== revision) throw fail(409);
  const item = suggestion.parse(current?.item ?? original);
  const guard = { ...filter, [path]: current ?? { $exists: false } };
  if (current?.state === "saving" && Date.now() - current.at < 60000)
    throw fail(409);
  if (current?.state === "approved" || current?.state === "rejected")
    throw fail(409);
  if (action !== "approve") {
    if (action === "edit" && !edit) throw fail(400);
    const result = await ProcessingJob.updateOne(guard, {
      $set: {
        [path]: {
          state: action === "reject" ? "rejected" : "edited",
          item: edit ?? item,
          revision: revision + 1,
        },
      },
    });
    if (!result.matchedCount) throw fail(409);
    return res.sendStatus(204);
  }
  const page = destinations[item.category];
  if (page === 3 && !item.date) throw fail(400);
  const recording = await Entry.findOne({
    userId,
    key: entry_id,
    _id: job.recording,
    kind: "Recording",
  });
  if (!recording) throw fail(404);
  const relatedIndex = item.related
    ? proposals.findIndex(
        (p, i) => i !== index && canonical(p.title) === canonical(item.related),
      )
    : -1;
  const related =
    relatedIndex >= 0
      ? await Entry.findOne({
          userId,
          "payload.source": source(entry_id, proposals[relatedIndex]),
        })
      : item.related
        ? await Entry.findOne({
            userId,
            "payload.title": item.related,
            "payload.page": { $in: [4, 5, 6, 7, 8] },
          })
        : null;
  const space =
    page >= 4 && page <= 8
      ? page
      : (related?.payload.space ?? recording.payload.space);
  const workspace = await Workspace.findOne({ userId, space });
  if (!workspace) throw fail(404);
  const fields: Record<string, string> = {
    Recording: String(entry_id),
    "Voice intent": item.intent,
  };
  for (const { label, value } of item.details) if (value) fields[label] = value;
  if (item.priority !== "Unknown") fields.Priority = item.priority;
  if (related)
    fields[related.payload.page === 7 ? "Project" : "Related"] = String(
      related.key,
    );
  if (item.related && !related) fields["Related title"] = item.related;
  const kind =
    page === 8
      ? fields.Type === "Habit"
        ? "Habit"
        : ["Journal", "Weekly reflection"].includes(fields.Type)
          ? "JournalEntry"
          : "PersonalGoal"
      : kinds[page];
  const payload = entry.parse({
    id: Date.now() * 1000 + randomInt(1000),
    user: true,
    title: item.title,
    page,
    space,
    body: item.description,
    date: item.date || undefined,
    time: item.time,
    day: 0,
    status: 1,
    progress: 0,
    source: token,
    fields,
  });
  const existing = await Entry.findOne({
    userId,
    $or: [
      { "payload.source": token },
      {
        "payload.page": page,
        "payload.title": item.title,
        "payload.date": item.date || null,
        "payload.time": item.time,
      },
    ],
  }).collation({ locale: "en", strength: 2 });
  if (existing && existing.payload.source !== token) throw fail(409);
  const claim = { revision, state: "saving", item, at: Date.now() };
  if (
    !(await ProcessingJob.updateOne(guard, { $set: { [path]: claim } }))
      .matchedCount
  )
    throw fail(409);
  const claimed = { ...filter, [path]: claim };
  try {
    const record = {
      userId,
      key: payload.id,
      workspace: workspace._id,
      kind,
      payload,
      links: [recording._id, ...(related ? [related._id] : [])],
    };
    const saved = existing ?? (await Entry.create(record));
    await ProcessingJob.updateOne(claimed, {
      $set: { [path]: { state: "approved", item, key: saved.key } },
    });
    res.json(saved.payload);
  } catch (e) {
    await ProcessingJob.updateOne(claimed, {
      $set: { [path]: { state: "edited", revision, item } },
    });
    throw e;
  }
});
