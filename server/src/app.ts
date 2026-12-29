import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import mongoose from "mongoose";
import {
  configured,
  missingAccountSettings,
  origin,
  production,
} from "./config";
import { secure, googleVerify } from "./auth";
import { entries } from "./entries";
import { ai, queue } from "./ai";
import { notion } from "./notion";
import { enabled, semantic, speech, speechProvider } from "./providers";
export function makeApp(verify = googleVerify) {
  const app = express();
  if (production) app.set("trust proxy", 1);
  app.use(
    helmet(),
    cors({ origin, credentials: true }),
    rateLimit({ windowMs: 60000, limit: 200 }),
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    express.json({ limit: "1400kb" }),
  );
  app.get("/health", (_, res) =>
    res.json({
      auth: configured,
      database: mongoose.connection.readyState === 1,
      ai: enabled,
      semantic,
      transcription: speech,
      processing: configured && enabled && speech,
      speechProvider,
      processingQueue: queue ? "bullmq" : "mongodb",
      storage: configured,
    }),
  );
  if (configured) {
    secure(app, verify);
    console.info("Account mode initialized.");
    app.use(entries, ai, notion);
  } else {
    console.error(
      "Account mode disabled. Missing " +
        missingAccountSettings.join(", ") +
        ". /auth/session will return 503. Check the root .env and restart the API.",
    );
    app.use((req, res) =>
      res.sendStatus(req.path.startsWith("/auth/") ? 503 : 401),
    );
  }
  const errors: express.ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) {
      if (res.writableEnded) return next();
      res.end();
      return;
    }
    const status =
      err instanceof z.ZodError
        ? 400
        : err.code === 11000
          ? 409
          : [400, 401, 403, 404, 409, 413, 415, 429, 503].includes(err.status)
            ? err.status
            : 502;
    res.status(status).json({ error: "Request failed" });
  };
  app.use(errors);
  return app;
}
