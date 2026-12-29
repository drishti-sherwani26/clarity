import { useState } from "react";
import { states, subject, type Plan, type Row } from "../lib/academic";

type Session = Plan["sessions"][number];

// Legacy generated sessions have v4 IDs. Use a custom UUIDv8 namespace for
// manual unit sessions so the existing schema and legacy records stay intact.
function manualId() {
  const id = crypto.randomUUID();
  return id.slice(0, 14) + "8" + id.slice(15);
}

function unitsFor(rows: Row[]) {
  const subjects = new Map<string, Map<string, Row[]>>();
  for (const row of rows) {
    const name = subject(row);
    const groups = subjects.get(name) ?? new Map<string, Row[]>();
    subjects.set(name, groups);
    if (row.assessment && !row.topic && !row.group) continue;
    const unit = row.group || "General";
    const items = groups.get(unit) ?? [];
    items.push(row);
    groups.set(unit, items);
  }
  return [...subjects].map(([name, groups]) => ({
    name,
    units: [...groups].map(([unit, items]) => ({
      name: unit,
      items,
      id: items[0].id,
      status: items.every((r) => r.status === items[0].status)
        ? items[0].status
        : "In Progress",
    })),
  }));
}
export default function UnitPlanner({
  plan,
  today,
  change,
  settings,
}: {
  plan: Plan;
  today: string;
  change: (patch: Partial<Plan>) => void;
  settings: () => void;
}) {
  const subjects = unitsFor(plan.rows);
  const choices = subjects.filter((s) => s.units.length);
  const [course, pick] = useState(""),
    [item, select] = useState(""),
    [date, setDate] = useState(today),
    [hours, setHours] = useState("1"),
    [editing, edit] = useState("");
  const selected = choices.find((s) => s.name === course) ?? choices[0];
  const unit = selected?.units.find((u) => u.id === item) ?? selected?.units[0];
  const units = new Map(
    choices.flatMap((s) =>
      s.units.flatMap((u) =>
        u.items.map(
          (row) => [row.id, { course: s.name, unit: u.name }] as const,
        ),
      ),
    ),
  );
  const manual = plan.sessions
    .filter((s) => s.id[14] === "8" && units.has(s.item))
    .sort((a, b) => a.date.localeCompare(b.date));
  const minutes = Math.round(Number(hours) * 60);
  const valid = !!date && minutes > 0 && Number(hours) <= 24;
  function reset() {
    edit("");
    setHours("1");
  }
  function add() {
    if (!valid || !unit) return;
    const patch = { item: unit.id, date, minutes };
    change({
      sessions: editing
        ? plan.sessions.map((s) => (s.id === editing ? { ...s, ...patch } : s))
        : [
            ...plan.sessions,
            { ...patch, id: manualId(), kind: "Study", done: false },
          ],
    });
    reset();
  }
  function startEdit(s: Session) {
    pick(units.get(s.item)!.course);
    select(s.item);
    setDate(s.date);
    setHours(String(Number((s.minutes / 60).toFixed(4))));
    edit(s.id);
  }
  return (
    <>
      <div className="ac-line ac-unit-header">
        <p>
          {subjects.length} {subjects.length === 1 ? "subject" : "subjects"} ·{" "}
          {choices.reduce((sum, s) => sum + s.units.length, 0)} units
        </p>
        <button onClick={settings}>Syllabus & goals</button>
      </div>
      {subjects.map((s) => (
        <section key={s.name} className="ac-saved-subject">
          <h2>{s.name}</h2>
          {!s.units.length && <p>No units recorded.</p>}
          {s.units.map((u) => (
            <div className="ac-unit-status" key={u.id}>
              <strong>{u.name}</strong>
              <div
                className="ac-status"
                role="group"
                aria-label={s.name + " · " + u.name + " status"}
              >
                {states.map((status) => (
                  <button
                    key={status}
                    aria-pressed={u.status === status}
                    onClick={() => {
                      const ids = new Set(u.items.map((r) => r.id));
                      change({
                        rows: plan.rows.map((r) =>
                          ids.has(r.id) ? { ...r, status } : r,
                        ),
                      });
                    }}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
      <section className="ac-manual">
        <h2>My study plan</h2>
        {selected && unit ? (
          <>
            <strong>Subject</strong>
            <div className="ac-line" role="group" aria-label="Plan subject">
              {choices.map((s) => (
                <button
                  key={s.name}
                  onClick={() => {
                    pick(s.name);
                    select(s.units[0].id);
                  }}
                  aria-pressed={selected === s}
                >
                  {s.name}
                </button>
              ))}
            </div>
            <strong>Unit</strong>
            <div className="ac-line" role="group" aria-label="Plan unit">
              {selected.units.map((u) => (
                <button
                  key={u.id}
                  onClick={() => select(u.id)}
                  aria-pressed={unit === u}
                >
                  {u.name}
                </button>
              ))}
            </div>
            <div className="ac-line ac-plan-form">
              <label>
                Study date
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label>
                Study hours
                <input
                  type="text"
                  inputMode="decimal"
                  value={hours}
                  onChange={(e) => setHours(e.target.value.replace(",", "."))}
                />
              </label>
              <button className="primary" disabled={!valid} onClick={add}>
                {editing ? "Update session" : "Add session"}
              </button>
              {editing && <button onClick={reset}>Cancel edit</button>}
            </div>
            {!valid && (
              <p role="alert">
                Choose a date and enter between one minute and 24 hours.
              </p>
            )}
          </>
        ) : (
          <p>Add a syllabus with units to start planning.</p>
        )}
        {manual.map((s) => {
          const names = units.get(s.item)!;
          return (
            <div className="ac-line ac-planned" key={s.id}>
              <label className="ac-line">
                <input
                  type="checkbox"
                  checked={s.done}
                  onChange={() =>
                    change({
                      sessions: plan.sessions.map((x) =>
                        x.id === s.id ? { ...x, done: !s.done } : x,
                      ),
                    })
                  }
                />
                <strong>
                  {names.course} · {names.unit}
                </strong>
              </label>
              <span>
                {s.date} ·{" "}
                {Math.floor(s.minutes / 60)
                  ? Math.floor(s.minutes / 60) + " h "
                  : ""}
                {s.minutes % 60 ? (s.minutes % 60) + " min" : ""}
              </span>
              <button onClick={() => startEdit(s)}>Edit</button>
              <button
                onClick={() => {
                  if (editing === s.id) reset();
                  change({
                    sessions: plan.sessions.filter((x) => x.id !== s.id),
                  });
                }}
              >
                Remove
              </button>
            </div>
          );
        })}
      </section>
    </>
  );
}
