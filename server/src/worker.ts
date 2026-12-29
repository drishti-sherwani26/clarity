import { startLocalWorker } from "./localWorker";
import { Worker } from "bullmq";
import { redis, uri } from "./config";
import { connect } from "./models";
import { enabled, speech } from "./providers";
import { processSession } from "./process";
if (!uri || !enabled || !speech)
  throw Error(
    "Configure MongoDB, Gemini and transcription before starting the worker",
  );
try {
  await connect(uri);
  if (!redis) startLocalWorker();
  else {
    const worker = new Worker(
      "clarity",
      (job) =>
        processSession(
          job.data,
          job.attemptsMade + 1 >= (job.opts.attempts || 1),
        ),
      { connection: redis, concurrency: 2 },
    );
    worker.on("error", () => console.error("Worker connection unavailable"));
    await worker.waitUntilReady();
    console.info("Recording worker connected to BullMQ.");
  }
} catch {
  console.error("Cannot connect worker. Check configuration.");
  process.exitCode = 1;
}
