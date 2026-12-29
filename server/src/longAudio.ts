import { spawn } from "node:child_process";
import type { Transcriber } from "./providers";
// Decode to mono 16 kHz PCM. Each sample occupies two bytes.
export function wave(pcm: Buffer) {
  const h = Buffer.alloc(44);
  h.write("RIFF");
  h.writeUInt32LE(pcm.length + 36, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24);
  h.writeUInt32LE(32000, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return new Blob([new Uint8Array(h), new Uint8Array(pcm)], {
    type: "audio/wav",
  });
}
export async function transcribeSession(
  audio: Blob,
  check: (audio: Blob, part: number) => ReturnType<Transcriber["transcribe"]>,
) {
  if (!process.env.FFMPEG_PATH) return check(audio, 0);
  const child = spawn(
    process.env.FFMPEG_PATH,
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "pipe",
      "-f",
      audio.type === "audio/mp4"
        ? "mov"
        : audio.type === "audio/webm"
          ? "matroska"
          : audio.type === "audio/mpeg"
            ? "mp3"
            : audio.type === "audio/ogg"
              ? "ogg"
              : "wav",
      "-i",
      "pipe:0",
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-f",
      "s16le",
      "pipe:1",
    ],
    { stdio: ["pipe", "pipe", "ignore"], windowsHide: true, timeout: 3600000 },
  );
  const finished = new Promise<boolean>((resolve) => {
    child.once("close", (code) => resolve(code === 0));
    child.once("error", () => resolve(false));
  });
  child.stdin.on("error", () => {});
  child.stdin.end(Buffer.from(await audio.arrayBuffer()));
  const result: Awaited<ReturnType<Transcriber["transcribe"]>> = [];
  const size = 32000 * 300;
  let buffer = Buffer.alloc(size),
    used = 0,
    seconds = 0;
  async function flush() {
    const rows = await check(
      wave(buffer.subarray(0, used)),
      10000 + Math.round(seconds / 300),
    );
    for (const row of rows)
      result.push({
        ...row,
        start: row.start + seconds,
        end: row.end + seconds,
      });
    seconds += used / 32000;
    used = 0;
    buffer = Buffer.alloc(size);
  }
  try {
    for await (const data of child.stdout) {
      let pos = 0;
      while (pos < data.length) {
        const n = data.copy(buffer, used, pos);
        used += n;
        pos += n;
        if (used === size) {
          if (seconds >= 14400) throw Error("Duration limit");
          await flush();
        }
      }
    }
    if (!(await finished)) throw Error("Decode failed");
    if (used) await flush();
    return result;
  } finally {
    child.kill();
  }
}
