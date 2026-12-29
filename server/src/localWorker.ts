import { ProcessingJob } from "./models";
import { processSession } from "./process";

// Only local jobs carry a due time. Rotate the run on each lease so stale workers cannot commit.
export async function takeLocalJob() {
  const job = await ProcessingJob.findOneAndUpdate(
    {
      localDue: { $lte: new Date() },
      state: { $in: ["Queued", "Transcribing", "Generating notes"] },
    },
    {
      $set: {
        localDue: new Date(Date.now() + 120000),
        state: "Transcribing",
        run: crypto.randomUUID(),
      },
      $inc: { localAttempts: 1 },
    },
    { sort: { localDue: 1 }, returnDocument: "after" },
  )
    .select("entry_id userId run localAttempts")
    .lean();
  if (!job) return false;
  const { userId, entry_id, run } = job;
  const active: (typeof job.state)[] = [
    "Queued",
    "Transcribing",
    "Generating notes",
  ];
  const filter = {
    userId,
    entry_id,
    run,
    state: { $in: active },
  };
  const attempt = job.localAttempts ?? 1;
  const renew = setInterval(() => {
    void ProcessingJob.updateOne(filter, {
      $set: { localDue: new Date(Date.now() + 120000) },
    }).catch(() => console.warn("Recording lease renewal failed."));
  }, 30000);
  try {
    if (attempt > 3) throw Error("Retry limit");
    await processSession({ uid: String(userId), entry_id, run }, attempt >= 3);
  } catch {
    await ProcessingJob.updateOne(filter, {
      $set:
        attempt >= 3
          ? {
              state: "Failed",
              failure: "Worker interrupted. Retry processing.",
            }
          : {
              state: "Queued",
              localDue: new Date(Date.now() + 5000 * 2 ** (attempt - 1)),
            },
    });
  } finally {
    clearInterval(renew);
  }
  return true;
}
export function startLocalWorker() {
  async function poll() {
    let more = false;
    try {
      more = await takeLocalJob();
    } catch {
      console.warn("Recording queue unavailable. Retrying.");
    }
    setTimeout(poll, more ? 10 : 3000);
  }
  void poll();
  console.info("Recording worker started on MongoDB queue.");
}
