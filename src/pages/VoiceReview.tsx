import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { Check, Pencil, X, Sparkles } from "lucide-react";
import type { Suggestion } from "../../server/src/voiceSchema";
import { names, paths, type Item } from "../lib/data";
import { api, useWork } from "../lib/work";
const pages = {
  Task: 2,
  Event: 3,
  Learning: 4,
  Opportunity: 5,
  Hackathon: 6,
  Project: 7,
  Personal: 8,
  Note: 10,
};
export type ReviewData = {
  suggestions?: Suggestion[];
  review?: Record<
    number,
    { state: string; item: Suggestion; key?: number; revision?: number }
  >;
};
export default function VoiceReview({
  id,
  run,
  result,
  refresh,
}: {
  id: number;
  run: string;
  result: ReviewData;
  refresh: () => Promise<unknown>;
}) {
  const { uid, receiveEntry, items } = useWork();
  const [draft, D] = useState<{ index: number; item: Suggestion }>(),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const lock = useRef(false);
  const cards = (result.suggestions ?? []).map((original, index) => {
    const decision = result.review?.[index],
      item = decision?.item ?? original;
    const page = pages[item.category];
    const duplicate = items.some(
      (v) =>
        v.page === page &&
        v.title.trim().toLowerCase() === item.title.toLowerCase() &&
        (v.date || "") === item.date &&
        v.time === item.time,
    );
    return {
      item,
      page,
      index,
      decision,
      duplicate,
      missing: page === 3 && !item.date,
    };
  });
  const pending = cards.filter(
    (c) => !["approved", "rejected"].includes(c.decision?.state ?? ""),
  );
  async function submit(
    action: "approve" | "reject" | "edit",
    indexes: number[],
    edit?: Suggestion,
  ) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    E("");
    try {
      for (const index of indexes) {
        const saved = await api<Item | undefined>(uid, "/jobs/" + id, "PATCH", {
          run,
          index,
          revision: result.review?.[index]?.revision ?? 0,
          action,
          edit,
        });
        if (saved) receiveEntry(saved);
      }
      D(undefined);
    } catch {
      E(
        "Could not complete that review. Check for duplicates, invalid dates or URLs, then retry. Completed decisions are saved.",
      );
    } finally {
      try {
        await refresh();
      } finally {
        lock.current = false;
        B(false);
      }
    }
  }
  if (!result.suggestions) return null;
  const editing = draft?.item;
  return (
    <section className="voiceReview" aria-label="AI review">
      <h2>
        <Sparkles /> AI review
      </h2>
      <p role="status">
        {busy
          ? "Saving decisions…"
          : cards.length
            ? pending.length + " pending · " + cards.length + " suggestions"
            : "No independent items found. Review the transcript or reprocess this session."}
      </p>
      {pending.length > 0 && (
        <div className="toolbar">
          <button
            className="primary"
            disabled={
              busy || !!draft || pending.some((v) => v.duplicate || v.missing)
            }
            onClick={() => {
              if (
                confirm(
                  "Save all pending suggestions to their listed destinations?",
                )
              )
                void submit(
                  "approve",
                  [...pending]
                    .sort(
                      (a, b) =>
                        Number(!!a.item.related) - Number(!!b.item.related),
                    )
                    .map((v) => v.index),
                );
            }}
          >
            Approve all
          </button>
          <button
            disabled={busy || !!draft}
            onClick={() => {
              if (confirm("Reject all pending suggestions?"))
                void submit(
                  "reject",
                  pending.map((v) => v.index),
                );
            }}
          >
            Reject all
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {cards.map(({ item, page, index, decision, duplicate, missing }) => {
        const change = (patch: Partial<Suggestion>) =>
          D({ index, item: { ...editing!, ...patch } });
        const done =
          decision?.state === "approved" || decision?.state === "rejected";
        return (
          <article key={index}>
            <div className="toolbar">
              <strong>
                {item.category} → {names[page]}
              </strong>
              <span>
                {item.confidence} confidence · {item.intent}
              </span>
            </div>
            {draft?.index === index && editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit("edit", [index], editing);
                }}
              >
                <label>
                  Destination
                  <select
                    value={editing.category}
                    onChange={(e) =>
                      change({
                        category: e.target.value as Suggestion["category"],
                      })
                    }
                  >
                    {Object.entries(pages).map(([k, v]) => (
                      <option key={k} value={k}>
                        {names[v]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Title
                  <input
                    required
                    maxLength={220}
                    value={editing.title}
                    onChange={(e) => change({ title: e.target.value })}
                  />
                </label>
                <label>
                  Description
                  <textarea
                    value={editing.description}
                    onChange={(e) => change({ description: e.target.value })}
                  />
                </label>
                <label>
                  Date
                  <input
                    type="date"
                    required={editing.category === "Event"}
                    value={editing.date}
                    onChange={(e) => change({ date: e.target.value })}
                  />
                </label>
                <label>
                  Time
                  <input
                    type="time"
                    value={editing.time}
                    onChange={(e) => change({ time: e.target.value })}
                  />
                </label>
                <label>
                  Priority
                  <select
                    value={editing.priority}
                    onChange={(e) =>
                      change({
                        priority: e.target.value as Suggestion["priority"],
                      })
                    }
                  >
                    {["Unknown", "High", "Normal", "Low"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Related title
                  <input
                    value={editing.related}
                    onChange={(e) => change({ related: e.target.value })}
                  />
                </label>
                {editing.details.map((d, i) => (
                  <label key={i}>
                    {d.label}
                    <input
                      value={d.value}
                      onChange={(e) =>
                        change({
                          details: editing.details.map((v, j) =>
                            i === j ? { ...v, value: e.target.value } : v,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <div className="toolbar">
                  <button
                    className="primary"
                    disabled={busy || !editing.title.trim()}
                  >
                    Save edits
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => D(undefined)}
                  >
                    Cancel edit
                  </button>
                </div>
              </form>
            ) : (
              <>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <p>
                  {page === 3 ? "Event" : "Due"} · {item.date || "Unknown"}{" "}
                  {item.time} · Priority · {item.priority}
                </p>
                {item.related && <p>Related · {item.related}</p>}
                {item.details.map((d, i) => (
                  <p key={i}>
                    {d.label} · {d.value}
                  </p>
                ))}
                {done ? (
                  decision?.key ? (
                    <Link to={paths[page] + "/" + decision.key}>
                      Approved · Open in {names[page]}
                    </Link>
                  ) : (
                    <p>Rejected</p>
                  )
                ) : (
                  <>
                    {(duplicate || missing) && (
                      <p>
                        {duplicate
                          ? "Already in this module. Edit or reject this suggestion."
                          : "Add a confirmed date before approval."}
                      </p>
                    )}
                    <div className="toolbar">
                      <button
                        className="primary"
                        disabled={busy || !!draft || duplicate || missing}
                        onClick={() => submit("approve", [index])}
                      >
                        <Check />
                        Approve
                      </button>
                      <button
                        disabled={busy || !!draft}
                        onClick={() => D({ index, item })}
                      >
                        <Pencil />
                        Edit
                      </button>
                      <button
                        disabled={busy || !!draft}
                        onClick={() => submit("reject", [index])}
                      >
                        <X />
                        Reject
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}
