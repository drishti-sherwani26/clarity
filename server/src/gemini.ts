const messages = {
  silent:
    "No speech detected. Check microphone input or choose another recording.",
  size: "Audio exceeds the inline limit. Configure FFmpeg for longer recordings.",
  config: "Gemini needs a server API key and model.",
  key: "Gemini rejected the API key or access permissions.",
  model:
    "The configured Gemini model is unavailable for this operation. Check GEMINI_MODEL and restart the API.",
  retired:
    "This Gemini model is no longer available to this account. Update GEMINI_MODEL and restart the API.",
  schema: "Gemini rejected the structured response schema. Check the API logs.",
  complexity:
    "Gemini rejected the response schema as too complex. Simplify its constraints before retrying.",
  media:
    "Gemini rejected the attachment format. Check the file format or configure FFmpeg.",
  request: "Gemini rejected a request parameter. Check the API logs.",
  quota: "Gemini quota reached. Try again later.",
  timeout: "Gemini timed out. Try a shorter request.",
  network: "Cannot reach Gemini. Try again shortly.",
  truncated:
    "Gemini reached its output limit even after splitting the syllabus. Try a smaller section. No partial results were saved.",
  malformed:
    "Gemini returned unreadable syllabus JSON after retrying. Try this section again.",
  incomplete:
    "The extracted topics did not match the syllabus section after retrying. Try a smaller section. No partial results were saved.",
  blocked:
    "Gemini blocked the syllabus response. Check the source document or use a different excerpt.",
  noContent:
    "Gemini returned no usable syllabus content. Check that the document is readable and try again.",
  capacity:
    "This syllabus exceeds the planner’s 1,500-item limit. Import a smaller academic period.",
  output: "Gemini returned an incomplete response. Please rephrase and retry.",
  unavailable: "Gemini is temporarily unavailable. Try again shortly.",
};
export class GeminiError extends Error {
  constructor(readonly reason: keyof typeof messages) {
    super(messages[reason]);
  }
  get status() {
    return this.reason === "quota"
      ? 429
      : this.reason === "timeout"
        ? 504
        : this.reason === "config"
          ? 503
          : 502;
  }
}
export function classify(e: unknown) {
  if (e instanceof GeminiError) return e;
  const { status, name, message } = (e ?? {}) as {
    status?: number;
    name?: string;
    message?: string;
  };
  if (status === 429) return new GeminiError("quota");
  if (
    status === 401 ||
    status === 403 ||
    /api.key|API_KEY/i.test(message || "")
  )
    return new GeminiError("key");
  if (
    status === 404 &&
    /no longer available|retired|deprecated/i.test(message || "")
  )
    return new GeminiError("retired");
  if (status === 404) return new GeminiError("model");
  if (status === 400) {
    if (/too many states|schema.{0,40}complex/i.test(message || ""))
      return new GeminiError("complexity");
    if (/response.?schema|schema|response.?mime/i.test(message || ""))
      return new GeminiError("schema");
    if (/mime|audio|media|inline.?data/i.test(message || ""))
      return new GeminiError("media");
    return new GeminiError("request");
  }
  if (
    status === 408 ||
    status === 504 ||
    name === "TimeoutError" ||
    name === "AbortError" ||
    /timed? ?out|aborted/i.test(message || "")
  )
    return new GeminiError("timeout");
  if (
    e instanceof TypeError ||
    /network|fetch failed|ECONN/i.test(message || "")
  )
    return new GeminiError("network");
  return new GeminiError("unavailable");
}
type Stage =
  | "model lookup"
  | "audio transcription"
  | "recording analysis"
  | "assistant"
  | "embedding";
function logFailure(
  stage: Stage,
  cause: unknown,
  error: GeminiError,
  attempt: number,
) {
  // Provider responses may echo payloads or request URLs. Only emit allowlisted metadata.
  const status = (cause as { status?: unknown })?.status;
  console.warn("Gemini request failed", {
    stage,
    attempt,
    httpStatus:
      cause instanceof GeminiError || typeof status !== "number"
        ? null
        : status,
    reason: error.reason,
    detail: messages[error.reason],
  });
}
export async function reliable<T>(
  run: () => Promise<T>,
  started = () => false,
  stage: Stage = "assistant",
) {
  try {
    return await run();
  } catch (e) {
    const error = classify(e);
    logFailure(stage, e, error, 1);
    if (
      started() ||
      !(
        error.reason === "network" ||
        (error.reason === "unavailable" &&
          [500, 502, 503].includes((e as { status?: number })?.status ?? 0))
      )
    )
      throw error;
    await new Promise((resolve) => setTimeout(resolve, 350));
    try {
      return await run();
    } catch (second) {
      const final = classify(second);
      logFailure(stage, second, final, 2);
      throw final;
    }
  }
}
