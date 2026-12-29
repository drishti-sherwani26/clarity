import { useState } from "react";
import { ChevronRight, Pencil } from "lucide-react";
import { subject, title, type Row } from "../lib/academic";

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item);
    const list = groups.get(name);
    if (list) list.push(item);
    else groups.set(name, [item]);
  }
  return [...groups];
}

function Name({
  kind,
  name,
  rename,
  toggle,
  open,
}: {
  kind: string;
  name: string;
  rename: (name: string) => void;
  toggle?: () => void;
  open?: boolean;
}) {
  const [editing, edit] = useState(false);
  return (
    <div className="ac-name">
      {editing ? (
        <input
          autoFocus
          aria-label={kind + " name"}
          defaultValue={name}
          maxLength={300}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.currentTarget.value = name;
              e.currentTarget.blur();
            }
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const next = e.currentTarget.value.trim();
            if (next && next !== name) rename(next);
            edit(false);
          }}
        />
      ) : (
        <>
          {toggle ? (
            <button aria-expanded={open} onClick={toggle}>
              <ChevronRight />
              {name}
            </button>
          ) : (
            <span>{name}</span>
          )}
          <button
            aria-label={"Edit " + kind.toLowerCase() + " " + name}
            onClick={() => edit(true)}
          >
            <Pencil />
          </button>
        </>
      )}
    </div>
  );
}

const options = ["Not Started", "Completed", "Needs Revision"] as const;
type Update = (rows: Row[], patch: Partial<Row>) => void;
function Unit({
  name,
  rows,
  update,
  first,
}: {
  name: string;
  rows: Row[];
  update: Update;
  first: boolean;
}) {
  const [open, expand] = useState(first);
  return (
    <div className="ac-unit">
      <Name
        kind="Unit"
        name={name || "Ungrouped"}
        open={open}
        toggle={() => expand(!open)}
        rename={(group) => update(rows, { group })}
      />
      {open &&
        rows.map((r) => (
          <div className="ac-topic" key={r.id}>
            <div>
              <Name
                kind="Topic"
                name={r.topic || r.group || subject(r)}
                rename={(topic) => update([r], { topic })}
              />
              {(r.date || r.marks || r.weight) && (
                <small>
                  {[
                    r.date,
                    r.marks && "Marks " + r.marks,
                    r.weight && "Weight " + r.weight,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              )}
            </div>
            <div
              className="ac-status"
              role="group"
              aria-label={"Progress for " + (r.topic || title(r))}
            >
              {options.map((status) => (
                <button
                  key={status}
                  aria-pressed={r.status === status}
                  onClick={() => update([r], { status })}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

function Subject({
  name,
  rows,
  update,
  first,
}: {
  name: string;
  rows: Row[];
  update: Update;
  first: boolean;
}) {
  const [open, expand] = useState(first);
  const topics = rows.filter((r) => !r.assessment || r.topic);
  return (
    <div className="ac-subject">
      <div className="ac-line">
        <Name
          kind="Subject"
          name={name}
          open={open}
          toggle={() => expand(!open)}
          rename={(subject) => update(rows, { subject })}
        />
        <small>
          {topics.filter((r) => r.status === "Completed").length} /{" "}
          {topics.length} complete
        </small>
      </div>
      {open && (
        <>
          {rows
            .filter((r) => r.assessment)
            .map((r) => (
              <label className="ac-line" key={r.id}>
                {r.assessment}
                <input
                  type="date"
                  value={r.date}
                  onChange={(e) => update([r], { date: e.target.value })}
                />
              </label>
            ))}
          {groupBy(topics, (r) => r.group).map(([group, items], i) => (
            <Unit
              key={items[0].id}
              name={group}
              rows={items}
              first={!i}
              update={update}
            />
          ))}
        </>
      )}
    </div>
  );
}

export function SyllabusReview({
  rows,
  file,
  update,
  profile,
}: {
  rows: Row[];
  file?: string;
  update: Update;
  profile: string[];
}) {
  const subjects = groupBy(rows, subject);
  return (
    <section className="ac-review">
      <h2>Review {file || "your syllabus"}</h2>
      <p>
        {subjects.length} {subjects.length === 1 ? "subject" : "subjects"} ·
        Expand a subject or unit to review topics. Use the pencil to rename it.
      </p>
      {profile.length > 0 && <p>{profile.join(" · ")}</p>}
      {subjects.map(([name, items], i) => (
        <Subject
          key={items[0].id}
          name={name}
          rows={items}
          update={update}
          first={!i}
        />
      ))}
    </section>
  );
}
