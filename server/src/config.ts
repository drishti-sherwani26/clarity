import { z } from "zod";
const env = process.env;
export const production = env.NODE_ENV === "production";
export const port = z.coerce
  .number()
  .int()
  .positive()
  .max(65535)
  .parse(env.PORT || 5000);
export const origin = new URL(env.CLIENT_URL || "http://localhost:5174").origin;
export const uri = env.MONGODB_URI || "";
export const audience = env.GOOGLE_CLIENT_ID?.trim() || "";
if (
  env.VITE_GOOGLE_CLIENT_ID?.trim() &&
  env.VITE_GOOGLE_CLIENT_ID.trim() !== audience
)
  throw Error("Google client IDs must match");
export const secret = env.SESSION_SECRET || "";
export const redis = env.REDIS_URL
  ? { url: z.url().parse(env.REDIS_URL), maxRetriesPerRequest: null }
  : null;
export const missingAccountSettings = Object.entries({
  MONGODB_URI: uri,
  GOOGLE_CLIENT_ID: audience,
  SESSION_SECRET: secret,
})
  .filter(([, value]) => !value)
  .map(([name]) => name);
export const configured = missingAccountSettings.length === 0;
if (secret && secret.length < 32)
  throw Error("SESSION_SECRET requires at least 32 random characters");
if (uri && !/^mongodb(\+srv)?:\/\//.test(uri))
  throw Error("Invalid MongoDB configuration");
if (production && (!configured || !origin.startsWith("https://")))
  throw Error(
    "Production requires MongoDB, Google identity, a session secret and HTTPS CLIENT_URL",
  );
export const fail = (status: number) =>
  Object.assign(Error("Request rejected"), { status });
export const budget = z.coerce
  .number()
  .int()
  .positive()
  .parse(env.AI_DAILY_LIMIT || 75);
export const limit = z.coerce
  .number()
  .int()
  .positive()
  .parse(env.AI_HOURLY_LIMIT || 15);
export const entry = z
  .object({
    id: z.number().int().nonnegative(),
    page: z.number().int().min(1).max(13),
    title: z.string().trim().min(1).max(5000),
    body: z.string().max(600000),
    space: z.number().int().min(4).max(8),
    status: z.number().int().min(0).max(4),
    time: z.string(),
    day: z.number().int().min(-36500).max(36500),
    progress: z.number().min(0).max(100),
    user: z.boolean().optional(),
    fields: z
      .record(
        z
          .string()
          .max(80)
          .refine(
            (k) =>
              !/[.$\0]/.test(k) &&
              !["__proto__", "constructor", "prototype"].includes(k),
          ),
        z.string().max(600000),
      )
      .optional(),
    file: z.uuid().optional(),
    date: z.iso.date().optional(),
    archived: z.boolean().optional(),
    source: z.string().optional(),
  })
  .strict();
export function mime(b: Buffer) {
  const h = b.subarray(0, 12).toString("hex");
  if (h.startsWith("89504e470d0a1a0a")) return "image/png";
  if (h.startsWith("ffd8ff")) return "image/jpeg";
  if (h.startsWith("255044462d")) return "application/pdf";
  if (h.startsWith("1a45dfa3")) return "audio/webm";
  if (h.startsWith("52494646") && h.endsWith("57415645")) return "audio/wav";
  if (h.startsWith("4f676753")) return "audio/ogg";
  if (h.slice(8, 16) === "66747970") return "audio/mp4";
  if (/^(494433|fffb|fff3|fff2)/.test(h)) return "audio/mpeg";
}
