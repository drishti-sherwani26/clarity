import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const path = new URL("../.env", import.meta.url);
const env = parseEnv(readFileSync(path, "utf8"));
function check(name, ok) {
  console.log(name, ok ? "OK" : "missing or invalid");
  if (!ok) process.exitCode = 1;
}
console.log("Root .env only. This check makes no provider requests.");
for (const name of ["MONGODB_URI", "GEMINI_API_KEY", "GEMINI_MODEL"])
  check(name, env[name]?.trim());
check("SESSION_SECRET", env.SESSION_SECRET?.length >= 32);
check(
  "GOOGLE_CLIENT_ID",
  env.GOOGLE_CLIENT_ID?.endsWith(".apps.googleusercontent.com"),
);
check(
  "VITE_GOOGLE_CLIENT_ID matches",
  !!env.GOOGLE_CLIENT_ID && env.VITE_GOOGLE_CLIENT_ID === env.GOOGLE_CLIENT_ID,
);
console.log(
  "Optional embeddings",
  env.GEMINI_EMBEDDING_MODEL?.trim() ? "configured" : "off",
);

const speech = env.TRANSCRIPTION_PROVIDER?.trim().toLowerCase() || "gemini";
check("Recording provider", speech === "gemini" || speech === "openai");
if (speech === "openai")
  check("TRANSCRIPTION_API_KEY", env.TRANSCRIPTION_API_KEY?.trim());
console.log(
  "Recording queue",
  env.REDIS_URL
    ? "BullMQ (run npm.cmd run worker)"
    : "MongoDB (integrated with npm.cmd run api)",
);
console.log("FFmpeg", env.FFMPEG_PATH ? "path configured" : "off");
