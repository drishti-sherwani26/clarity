import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles, GraduationCap } from "lucide-react";
import { api, upload, fileUrl, useWork } from "../lib/work";
import {
  blank,
  empty,
  planner,
  states,
  subject,
  title,
  days,
  goal,
  type Plan,
  type Row,
} from "../lib/academic";
import UnitPlanner from "./UnitPlanner";
import { SyllabusReview } from "./AcademicReview";
import "./academics.css";

const labels = {
  institution: "Institution / school",
  country: "Country",
  level: "Education level",
  program: "Degree / program",
  department: "Department / branch",
  year: "Academic year",
  periodType: "Period system",
  period: "Term / class / grade",
  grading: "Grading system",
  goal: "Goal type",
  current: "Current score",
  target: "Target score",
  minimum: "Scale minimum (default 0)",
  maximum: "Scale maximum",
  earned: "Completed credits",
  remaining: "Future credits",
  hours: "Daily study hours",
  subject: "Subject / course",
  code: "Course code",
  group: "Unit / chapter / module path",
  topic: "Topic / lesson",
  assessment: "Exam / assessment",
  date: "Due date",
  marks: "Marks",
  weight: "Weight",
  priority: "Priority · 5 highest",
  difficulty: "Difficulty · 5 hardest",
  confidence: "Confidence · 5 strongest",
  frequency: "Past question count",
  minutes: "Study minutes",
  status: "Progress",
};
const scores = ["CGPA", "SGPA", "GPA", "Percentage", "Letter grade", "Custom"];
const levels = ["1", "2", "3", "4", "5"];
const options: Record<string, readonly string[]> = {
  periodType: ["Semester", "Trimester", "Quarter", "Annual", "Custom"],
  goal: scores,
  status: states,
  priority: levels,
  difficulty: levels,
  confidence: levels,
};
function fields(
  value: object,
  change: (patch: Record<string, string>) => void,
) {
  return (
    <div className="ac-fields">
      {Object.entries(value).map(([key, v]) => {
        if (!(key in labels)) return null;
        const props = {
          value: v,
          onChange: (e: { target: { value: string } }) =>
            change({ [key]: e.target.value }),
        };
        return (
          <label key={key}>
            {labels[key as keyof typeof labels]}
            {options[key] ? (
              <select {...props}>
                {key !== "status" && <option value="">Choose…</option>}
                {v && !options[key].includes(v) && <option>{v}</option>}
                {options[key].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            ) : (
              <input
                {...props}
                maxLength={300}
                type={key === "date" ? "date" : "text"}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
function progress(rows: Row[]) {
  const n = rows.filter((r) => r.status === "Completed").length;
  return (
    <span>
      {n} of {rows.length} complete{" "}
      {rows.length > 0 && <progress value={n} max={rows.length} />}
    </span>
  );
}
export default function Academics() {
  const { uid } = useWork();
  const q = useQuery({
    queryKey: ["academic", uid],
    queryFn: async () =>
      uid === "demo"
        ? planner.parse(
            JSON.parse(
              localStorage.getItem("clarity.demo.academic") || "null",
            ) || empty,
          )
        : api<Plan>(uid, "/academics"),
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <div className="academic">
      <div className="heading">
        <h1>Academics</h1>
      </div>
      {q.isError ? (
        <button onClick={() => q.refetch()}>
          Couldn’t load planner · Retry
        </button>
      ) : q.data ? (
        <Workspace key={uid} saved={q.data} />
      ) : (
        <p>Loading planner…</p>
      )}
    </div>
  );
}
function Workspace({ saved }: { saved: Plan }) {
  const { uid, today, services } = useWork(),
    cache = useQueryClient();
  const [draft, set] = useState<Plan>(),
    [busy, run] = useState(""),
    [error, warn] = useState(""),
    [beforeReview, remember] = useState<Plan>(),
    [review, preview] = useState(false),
    [settings, showSettings] = useState(false),
    [syllabus, paste] = useState(""),
    [file, choose] = useState<File>(),
    fileInput = useRef<HTMLInputElement>(null),
    uploaded = useRef<{ source: File; id: string } | null>(null),
    [question, ask] = useState(""),
    [answer, reply] = useState("");
  const unitView = !review && !settings && saved.rows.length > 0;
  const p = (review ? beforeReview : draft) || saved,
    profile = p.profile,
    stats = goal(profile),
    ai = uid !== "demo" && services.ai;
  const groups = [...new Set(p.rows.map(subject))];
  function change(patch: Partial<Plan>) {
    set({ ...p, ...patch });
    warn("");
  }
  function update(id: string, patch: Partial<Row>) {
    change({ rows: p.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  }
  async function action(label: string, fn: () => Promise<void>) {
    run(label);
    warn("");
    try {
      await fn();
    } catch (e) {
      const msg = (e as Error).message;
      warn(
        msg.includes("(409)")
          ? "Another device saved changes. Reload before editing again."
          : msg,
      );
    } finally {
      run("");
    }
  }
  function save() {
    return action("Saving…", async () => {
      const result = planner.safeParse(draft || saved);
      if (!result.success) {
        const issue = result.error.issues[0];
        throw Error(issue.path.join(" / ") + " — " + issue.message);
      }
      let data = result.data;
      if (review && file) {
        if (uploaded.current?.source !== file)
          uploaded.current = { source: file, id: await upload(uid, file) };
        const id = uploaded.current.id;
        if (!data.documents.some((doc) => doc.file === id))
          data.documents.push({ file: id, name: file.name });
      }
      if (uid === "demo") {
        data.version++;
        localStorage.setItem("clarity.demo.academic", JSON.stringify(data));
      } else data = await api<Plan>(uid, "/academics", "PUT", data);
      cache.setQueryData(["academic", uid], data);

      set(undefined);
      remember(undefined);
      preview(false);
      if (review || (!saved.rows.length && data.rows.length)) {
        showSettings(false);
        window.scrollTo(0, 0);
      }
      reply("");
    });
  }
  function capture() {
    return action("Organizing your syllabus with Gemini…", async () => {
      const hours = Number(profile.hours);
      if (!Number.isFinite(hours) || hours < 1 / 60 || hours > 24)
        throw Error("Enter daily study hours between one minute and 24 hours.");
      if (file && (file.size > 14 * 1024 * 1024 || file.size < 12))
        throw Error("Choose a nonempty document up to 14 MB.");
      const input = {
        syllabus: syllabus.trim(),
        today,
        hours,
        current: profile.current,
        target: profile.target,
      };
      const form = file ? new FormData() : undefined;
      if (form && file) {
        form.set("input", JSON.stringify(input));
        form.set("file", file);
      }
      const result = await api<{
        profile: Partial<Plan["profile"]>;
        rows: Row[];
      }>(uid, "/academics/capture", "POST", form ?? input);
      const additions = Object.fromEntries(
        Object.entries(result.profile).filter(
          ([key, v]) => v && !profile[key as keyof Plan["profile"]],
        ),
      );
      if (!result.rows.length && !Object.keys(additions).length)
        throw Error(
          "No academic information found. Check your syllabus and try again.",
        );
      const next = {
        ...p,
        profile: { ...profile, ...additions },
        rows: [...p.rows, ...result.rows],
      };
      set(next);
      window.scrollTo(0, 0);
      remember(draft);
      preview(true);
    });
  }
  const { current, target, hours, ...advanced } = profile;
  function editProfile(patch: Record<string, string>) {
    change({ profile: { ...profile, ...patch } });
  }
  const dates = p.rows
    .filter((r) => r.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      {review && draft && (
        <fieldset disabled={!!busy}>
          <SyllabusReview
            file={file?.name}
            rows={draft.rows.slice(p.rows.length)}
            profile={Object.entries(draft.profile).flatMap(([key, value]) =>
              key in labels && value !== p.profile[key as keyof Plan["profile"]]
                ? [labels[key as keyof typeof labels] + " · " + value]
                : [],
            )}
            update={(rows, patch) => {
              const ids = new Set(rows.map((r) => r.id));
              set(
                (current) =>
                  current && {
                    ...current,
                    rows: current.rows.map((r) =>
                      ids.has(r.id) ? { ...r, ...patch } : r,
                    ),
                  },
              );
              warn("");
            }}
          />
        </fieldset>
      )}
      {unitView && (
        <fieldset disabled={!!busy}>
          <UnitPlanner
            plan={p}
            today={today}
            change={change}
            settings={() => {
              showSettings(true);
              window.scrollTo(0, 0);
            }}
          />
        </fieldset>
      )}
      <div hidden={review || unitView}>
        {settings && !review && (
          <button
            onClick={() => {
              showSettings(false);
              window.scrollTo(0, 0);
            }}
          >
            Back to subjects
          </button>
        )}
        <fieldset disabled={!!busy}>
          <section>
            <div className="ac-line">
              <GraduationCap />
              <h2>Academic Goals</h2>
              <span>
                {profile.goal} {profile.current || "—"} →{" "}
                {profile.target || "—"}
              </span>
            </div>
            {fields({ current, target, hours }, editProfile)}
            {stats?.progress !== undefined && (
              <p>
                {stats.progress}% of target{" "}
                <progress value={stats.progress} max="100" />
              </p>
            )}
            {stats?.required !== undefined && (
              <p>
                Required future average{" "}
                {Math.max(+profile.minimum, stats.required).toFixed(2)}{" "}
                {stats.required > +profile.maximum && "· exceeds your scale"}
              </p>
            )}
            <details>
              <summary>Advanced settings</summary>
              {fields(advanced, editProfile)}
              <label className="ac-line">
                <input
                  type="checkbox"
                  checked={profile.weighted}
                  onChange={(e) =>
                    change({
                      profile: { ...profile, weighted: e.target.checked },
                    })
                  }
                />
                My target uses a cumulative credit-weighted mean across
                completed and future credits.
              </label>
            </details>
          </section>
          <section className="ac-capture">
            <div className="ac-line">
              <Sparkles />
              <h2>Plan from your syllabus</h2>
            </div>
            <label htmlFor="academic-syllabus">Complete syllabus</label>
            <textarea
              id="academic-syllabus"
              rows={8}
              maxLength={120000}
              value={syllabus}
              onChange={(e) => paste(e.currentTarget.value)}
              placeholder="Paste all your subjects, units, topics and exam dates here…"
            />
            <div className="ac-line">
              <label>
                Optional PDF or image
                <input
                  ref={fileInput}
                  type="file"
                  aria-label="Optional syllabus file"
                  disabled={review}
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => choose(e.target.files?.[0])}
                />
              </label>
              {file && !review && (
                <button
                  onClick={() => {
                    choose(undefined);
                    uploaded.current = null;
                    if (fileInput.current) fileInput.current.value = "";
                  }}
                >
                  Clear file
                </button>
              )}
            </div>
            {ai ? (
              <p>
                Gemini will organize your syllabus. Review the subjects and
                units before saving. PDF, PNG or JPEG up to 14 MB.
              </p>
            ) : (
              <p>
                Sign in with Gemini configured to generate a plan from a
                syllabus. You can also add items manually.
              </p>
            )}
            <button
              className="primary"
              disabled={!ai || (!file && !syllabus.trim())}
              onClick={capture}
            >
              <Sparkles />
              Generate Study Plan
            </button>
            {p.documents.map((d) => (
              <button
                key={d.file}
                onClick={() =>
                  action("Opening…", async () => {
                    const url = await fileUrl(uid, d.file);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = d.name;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 60000);
                  })
                }
              >
                {d.name} ↓
              </button>
            ))}
          </section>
          {!review && !unitView && (
            <>
              <section>
                <div className="ac-line">
                  <h2>Syllabus & assessments</h2>
                  {progress(
                    p.rows.filter((r) => !r.assessment || r.topic || r.group),
                  )}
                </div>
                <p>
                  Use one row per topic or assessment. Match subject names or
                  course codes across documents.
                </p>
                {dates
                  .filter((r) => r.assessment)
                  .map((r) => {
                    const n = days(r.date, today);
                    return (
                      <p key={r.id}>
                        {r.date} · {subject(r)} · {r.assessment} ·{" "}
                        {n === 0 ? "Today" : n > 0 ? n + " days left" : "Past"}
                      </p>
                    );
                  })}
                {groups.map((g) => {
                  const rows = p.rows.filter((r) => subject(r) === g);
                  return (
                    <div key={g} className="ac-line">
                      <strong>{g}</strong>
                      {progress(
                        rows.filter((r) => !r.assessment || r.topic || r.group),
                      )}
                    </div>
                  );
                })}
                {p.rows.slice(saved.rows.length).map((r) => (
                  <details
                    key={r.id}
                    open={!saved.rows.some((x) => x.id === r.id)}
                  >
                    <summary>
                      {title(r)} · {r.status}
                    </summary>
                    {fields(
                      {
                        subject: r.subject,
                        group: r.group,
                        topic: r.topic,
                        assessment: r.assessment,
                        date: r.date,
                        status: r.status,
                      },
                      (patch) => update(r.id, patch),
                    )}
                    <details>
                      <summary>Topic details</summary>
                      {fields(
                        {
                          code: r.code,
                          minutes: r.minutes,
                          marks: r.marks,
                          weight: r.weight,
                          priority: r.priority,
                          difficulty: r.difficulty,
                          confidence: r.confidence,
                          frequency: r.frequency,
                        },
                        (patch) => update(r.id, patch),
                      )}
                    </details>
                    <button
                      onClick={() => {
                        if (confirm("Remove this item and its sessions?"))
                          change({
                            rows: p.rows.filter((x) => x.id !== r.id),
                            sessions: p.sessions.filter((s) => s.item !== r.id),
                          });
                      }}
                    >
                      Remove item
                    </button>
                  </details>
                ))}
                <button
                  className="primary"
                  onClick={() => change({ rows: [...p.rows, blank()] })}
                >
                  Add topic or assessment
                </button>
              </section>
              {ai && (
                <section>
                  <h2>Academic assistant</h2>
                  <p>
                    Send your saved planner and question to Gemini for advice.
                  </p>
                  <input
                    placeholder="Which topics remain?"
                    aria-label="Academic question"
                    value={question}
                    onChange={(e) => ask(e.target.value)}
                  />
                  <button
                    disabled={!!draft || !question.trim()}
                    onClick={() =>
                      action("Asking Gemini…", async () =>
                        reply(
                          (
                            await api<{ answer: string }>(
                              uid,
                              "/academics/ask",
                              "POST",
                              { question, today },
                            )
                          ).answer,
                        ),
                      )
                    }
                  >
                    Ask Gemini
                  </button>
                  <p className="whitespace-pre-wrap">{answer}</p>
                </section>
              )}
            </>
          )}
        </fieldset>
      </div>
      {(draft || error || busy) && (
        <div className="ac-bar ac-line" role="status">
          {busy ||
            error ||
            (review ? "Review your syllabus before saving" : "Unsaved changes")}
          {draft && !busy && (
            <>
              <button
                onClick={() => {
                  set(beforeReview);
                  remember(undefined);
                  preview(false);
                  warn("");
                }}
              >
                Discard
              </button>
              <button className="primary" onClick={save}>
                {review ? "Approve & Save" : "Save changes"}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
