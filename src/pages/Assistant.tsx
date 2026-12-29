import { useState, useRef } from "react";
import Markdown from "react-markdown";
import { useWork, checkSession, apiUrl, headers, fresh } from "../lib/work";
import { item, names, type Item } from "../lib/data";
import type { Analysis } from "../../server/src/providers";
export function Preview({ a, source }: { a: Analysis; source: string }) {
  const { editor, items } = useWork();
  return (
    <div className="prose">
      <h2>{a.title}</h2>
      <p>AI draft · Verify against your source</p>
      <Markdown skipHtml disallowedElements={["img"]}>
        {a.summary}
      </Markdown>
      <p>{[a.category, ...a.tags].join(" · ")}</p>
      {a.requirements.map((r, i) => (
        <p key={i}>{r}</p>
      ))}
      <h3>Suggestions</h3>
      {a.recommendations.map((r, i) => (
        <p key={i}>{r}</p>
      ))}
      {a.actions.map((v, i) => (
        <button
          key={i}
          disabled={items.some((x) => x.source === source + "-" + i)}
          onClick={() =>
            editor({
              ...item(
                2,
                v.title,
                Math.max(4, names.slice(0, 9).indexOf(v.workspace)),
                v.description,
              ),
              date: /^\d{4}-\d\d-\d\d$/.test(v.deadline)
                ? v.deadline
                : undefined,
              fields: { Priority: v.priority },
              source: source + "-" + i,
            })
          }
        >
          Review task · {v.title}
        </button>
      ))}
    </div>
  );
}

async function stream(
  uid: string,
  input: unknown,
  partial: (s: string) => void,
) {
  const response = await fetch(apiUrl + "/assistant", {
    method: "POST",
    credentials: "include",
    headers: {
      ...headers(uid),
      Accept: "application/x-ndjson",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(100000),
  });
  checkSession(response.status);
  if (!response.ok && response.headers.get("content-type")?.includes("json")) {
    const data = await response.json();
    if (typeof data.error === "string" && data.error !== "Request failed")
      throw Error(data.error);
  }
  if (!response.ok || !response.body)
    throw Error(
      response.status === 409
        ? "Request already submitted. Refresh your conversation history."
        : response.status === 429
          ? "Your usage limit has been reached."
          : response.status === 413
            ? "Choose a document up to 10 MB."
            : "Could not complete the request. Check Gemini configuration.",
    );
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (pending + value).split("\n");
    pending = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const chunk = JSON.parse(line);
      if (chunk.error) throw Error(chunk.error);
      if (chunk.text) partial(chunk.text);
      if (chunk.result) return chunk.result as Analysis;
    }
  }
  throw Error("Response interrupted. Try again.");
}
export default function Assistant({ context }: { context?: Item }) {
  const { uid, services, items, receiveEntry, today, remove } = useWork();
  const lock = useRef(false);
  const prompts =
    context?.page === 2
      ? [
          "Break this task into concrete next steps",
          "Check dependencies and timing",
        ]
      : context?.page === 8
        ? ["Suggest a manageable next step", "Reflect on this entry"]
        : context?.page === 9
          ? [
              "Summarize the available recording notes",
              "List decisions and follow-ups",
            ]
          : context?.page === 4
            ? ["Plan my next milestones", "What should I study next?"]
            : context?.page === 1
              ? [
                  "Extract requirements, deadlines and suggested tasks",
                  "Categorize this capture",
                ]
              : context?.page === 7
                ? ["Break this project into tasks"]
                : context
                  ? [
                      "Summarize this material",
                      "Create revision flashcards",
                      "Find key concepts and open questions",
                    ]
                  : [
                      "Plan my day",
                      "What deadlines are approaching?",
                      "Reflect on my week",
                    ];
  const [query, Q] = useState(context ? prompts[0] : ""),
    [busy, B] = useState(false),
    [preview, P] = useState(""),
    [error, E] = useState(""),
    [answer, A] = useState<{ id: number; a: Analysis }>();
  const history = items.filter((v) => v.page === 11 && v.fields?.Analysis);
  return (
    <article className="conversation">
      <h2>{context?.title || "How can I help?"}</h2>
      <p>
        {services.ai
          ? "Gemini will receive your question, relevant records and selected material."
          : "Gemini needs a connected account, server API key and model."}
      </p>
      <div className="toolbar">
        {prompts.map((v) => (
          <button disabled={busy} key={v} onClick={() => Q(v)}>
            {v}
          </button>
        ))}
      </div>
      {answer && !busy && (
        <button
          onClick={() => {
            A(undefined);
            Q("");
            E("");
          }}
        >
          New conversation
        </button>
      )}
      {!busy && history.length > 0 && (
        <details>
          <summary>Conversation history</summary>
          {history.map((v) => (
            <div className="record" key={v.id}>
              <button
                className="label"
                onClick={() => {
                  A({ id: v.id, a: JSON.parse(v.fields!.Analysis) });
                  Q("");
                }}
              >
                {v.title}
              </button>
              <button
                onClick={() => {
                  if (confirm("Delete this conversation?")) {
                    void remove(v);
                    A(undefined);
                  }
                }}
              >
                Delete
              </button>
            </div>
          ))}
        </details>
      )}
      {busy && (
        <p className="whitespace-pre-wrap" role="status">
          {preview || "Thinking…"}
        </p>
      )}
      {!busy && answer && (
        <>
          <p className="question">
            {history.find((v) => v.id === answer.id)?.title}
          </p>
          <Preview a={answer.a} source={"chat" + answer.id} />
        </>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (lock.current || !query.trim() || !services.ai) return;
          lock.current = true;
          const chat = fresh(11, query.trim());
          B(true);
          P("");
          E("");
          try {
            const a = await stream(
              uid,
              {
                query,
                requestId: chat.id,
                page: location.pathname,
                id: context?.id,
                today,
                history: answer?.id,
              },
              P,
            );
            receiveEntry({
              ...chat,
              body: a.summary,
              fields: {
                Analysis: JSON.stringify(a),
                ...(answer ? { Previous: String(answer.id) } : {}),
              },
            });
            A({ a, id: chat.id });
            Q("");
          } catch (err) {
            E(
              err instanceof TypeError
                ? "Connection interrupted. Refresh history before retrying."
                : (err as Error).name === "TimeoutError"
                  ? "Response timed out. Refresh history before retrying."
                  : (err as Error).message,
            );
          } finally {
            lock.current = false;
            B(false);
          }
        }}
      >
        <textarea
          disabled={busy}
          aria-label="Question"
          rows={3}
          placeholder="Ask a question…"
          value={query}
          maxLength={3000}
          required
          onChange={(e) => Q(e.target.value)}
        />
        <p role="alert">{error}</p>
        <button
          className="primary"
          disabled={!services.ai || busy || !query.trim()}
        >
          Ask
        </button>
      </form>
    </article>
  );
}
