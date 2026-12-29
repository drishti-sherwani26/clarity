import { z } from "zod";
const str = z.string().trim().max(300);
export const details = {
  institution: str,
  country: str,
  level: str,
  program: str,
  department: str,
  year: str,
  periodType: str,
  period: str,
  grading: str,
};
const number = z.union([
  z.literal(""),
  z.string().regex(/^\d{1,7}(\.\d{1,6})?$/),
]);
export const profile = z.strictObject({
  ...details,
  goal: str,
  current: str,
  target: str,
  minimum: number.default(""),
  maximum: number,
  earned: number,
  remaining: number,
  hours: number.refine((v) => +v <= 24),
  weighted: z.boolean(),
});
const facts = {
  subject: str,
  code: str,
  group: str,
  topic: str,
  assessment: str,
  date: z.union([z.literal(""), z.iso.date()]),
  marks: str,
  weight: str,
};
export const states = [
  "Not Started",
  "In Progress",
  "Completed",
  "Needs Revision",
] as const;
const level = z.enum(["", "1", "2", "3", "4", "5"]);
export const row = z
  .strictObject({
    ...facts,
    id: z.uuid(),
    status: z.enum(states),
    priority: level,
    difficulty: level,
    confidence: level,
    frequency: number,
    minutes: number.refine(
      (v) => !v || (+v >= 1 && +v <= 1440 && Number.isInteger(+v)),
    ),
  })
  .refine(
    (v) => !!(v.subject || v.code || v.assessment || v.topic || v.group),
    "Enter a subject, course code, assessment, group or topic.",
  );
const session = z.strictObject({
  id: z.uuid(),
  item: z.uuid(),
  date: z.iso.date(),
  kind: z.enum(["Study", "Revision", "Practice"]),
  minutes: z.number().int().min(1).max(1440),
  done: z.boolean(),
});
export const planner = z
  .strictObject({
    version: z.int().nonnegative(),
    profile,
    rows: z.array(row).max(1500),
    sessions: z.array(session).max(5000),
    documents: z.array(z.strictObject({ file: z.uuid(), name: str })).max(100),
  })
  .refine(
    (p) =>
      new Set(p.rows.map((r) => r.id)).size === p.rows.length &&
      new Set(p.sessions.map((s) => s.id)).size === p.sessions.length &&
      p.sessions.every((s) => p.rows.some((r) => r.id === s.item)),
    "Invalid study references",
  );
export type Plan = z.infer<typeof planner>;
export type Row = z.infer<typeof row>;
export const empty: Plan = {
  version: 0,
  profile: {
    institution: "",
    country: "",
    level: "",
    program: "",
    department: "",
    year: "",
    periodType: "",
    period: "",
    grading: "",
    goal: "",
    current: "",
    target: "",
    minimum: "",
    maximum: "",
    earned: "",
    remaining: "",
    hours: "",
    weighted: false,
  },
  rows: [],
  sessions: [],
  documents: [],
};
export function blank(): Row {
  return {
    subject: "",
    code: "",
    group: "",
    topic: "",
    assessment: "",
    date: "",
    marks: "",
    weight: "",
    id: crypto.randomUUID(),
    status: "Not Started",
    priority: "",
    difficulty: "",
    confidence: "",
    frequency: "",
    minutes: "",
  };
}
export const subject = (r: Row) => r.subject || r.code || "Unassigned";
export const title = (r: Row) =>
  [subject(r), r.group, r.topic, r.assessment].filter(Boolean).join(" · ");
export const days = (date: string, today: string) =>
  (Date.parse(date) - Date.parse(today)) / 86400000;
export function goal(p: Plan["profile"]) {
  const a = Number(p.current),
    b = Number(p.target),
    min = +p.minimum,
    max = +p.maximum;
  if (
    !p.current ||
    !p.target ||
    p.goal === "Letter grade" ||
    !max ||
    min >= max ||
    ![a, b].every((x) => Number.isFinite(x) && x >= min && x <= max)
  )
    return;
  return {
    progress:
      b > min
        ? Math.min(100, Math.round((100 * (a - min)) / (b - min)))
        : undefined,
    required:
      p.weighted && +p.earned > 0 && +p.remaining > 0
        ? b + ((b - a) * +p.earned) / +p.remaining
        : undefined,
  };
}
export function rank(p: Plan, today: string) {
  const pending = p.rows.filter(
    (r) => r.status !== "Completed" && (!r.assessment || r.topic || r.group),
  );
  const exams = p.rows
    .filter((r) => r.status !== "Completed" && r.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  return pending
    .map((r) => {
      const same = (x: Row) =>
        !!(x.code && r.code
          ? x.code === r.code
          : x.subject && x.subject === r.subject);
      const due = exams.find((x) => x.id === r.id || same(x))?.date;
      const left = due ? days(due, today) : Infinity;
      const remaining = pending.filter((x) => x.id === r.id || same(x));
      const count = remaining.length;
      const workload = remaining.reduce(
        (sum, x) => sum + (+x.minutes || 15 * (+x.difficulty || 3)),
        0,
      );
      const minutes = +r.minutes || 15 * (+r.difficulty || 3);
      const pressure =
        +p.profile.hours &&
        workload > 60 * +p.profile.hours * Math.max(1, left);
      const score =
        (left <= 2 ? 10 : left <= 7 ? 6 : left <= 14 ? 3 : 0) +
        (+r.priority || 0) +
        (+r.difficulty || 0) +
        (r.confidence ? 6 - Number(r.confidence) : 0) +
        Math.min(4, +r.frequency) +
        Math.min(3, count - 1) +
        (pressure ? 4 : 0) +
        (r.status === "Needs Revision" ? 3 : 0);
      return {
        r,
        minutes,
        due,
        score,
        label:
          score >= 14
            ? "Critical"
            : score >= 9
              ? "High"
              : score >= 5
                ? "Medium"
                : "Low",
        reason: [
          due && "Due " + due,
          count + " remaining",
          r.difficulty && "difficulty " + r.difficulty + "/5",
          r.confidence && "confidence " + r.confidence + "/5",
          r.priority && "priority " + r.priority + "/5",
          r.frequency && "frequency " + r.frequency,
          pressure && "limited time",
          r.status === "Needs Revision" && "revision needed",
        ]
          .filter(Boolean)
          .join(" · "),
      };
    })
    .sort((a, b) => b.score - a.score);
}
export function schedule(p: Plan, today: string, order: string[] = []) {
  if (!planner.safeParse(p).success)
    throw Error(
      "Check profile, topic and session values before generating a plan.",
    );
  const cap = Math.floor(+p.profile.hours * 60);
  if (!cap)
    throw Error(
      "Set at least one minute of daily study time in Academic Goals.",
    );
  const results: Plan["sessions"] = p.sessions.filter((s) => s.done);
  const used = new Map<string, number>();
  for (const s of results)
    used.set(s.date, (used.get(s.date) || 0) + s.minutes);
  const tasks = rank(p, today).sort(
    (a, b) =>
      (a.due || "9999").localeCompare(b.due || "9999") ||
      order.indexOf(a.r.id) - order.indexOf(b.r.id),
  );
  for (const { r, minutes, due } of tasks) {
    let date = today;
    for (const kind of ["Study", "Practice", "Revision"] as const) {
      if (kind === "Study" && r.status === "Needs Revision") continue;
      let left = kind === "Study" ? minutes : Math.ceil(minutes / 2);
      left -= results
        .filter((s) => s.item === r.id && s.kind === kind)
        .reduce((sum, s) => sum + s.minutes, 0);
      if (left <= 0) continue;
      while (left) {
        if (results.length >= 5000 || days(date, today) > 3650)
          throw Error(
            "Plan too long. Increase daily hours or reduce workload.",
          );
        const free = cap - (used.get(date) || 0);
        if (free > 0) {
          const n = Math.min(left, free);
          results.push({
            id: crypto.randomUUID(),
            item: r.id,
            date,
            minutes: n,
            kind,
            done: false,
          });
          used.set(date, cap - free + n);
          left -= n;
        }
        if (
          left ||
          (kind !== "Revision" &&
            (!due || days(due, date) > (kind === "Study" ? 2 : 1)))
        )
          date = new Date(Date.parse(date) + 86400000)
            .toISOString()
            .slice(0, 10);
      }
    }
  }
  return results.sort((a, b) => a.date.localeCompare(b.date));
}
