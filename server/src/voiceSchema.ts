import { z } from "zod";
export const proposal = z.strictObject({
  category: z.enum([
    "Task",
    "Event",
    "Learning",
    "Opportunity",
    "Hackathon",
    "Project",
    "Personal",
    "Note",
  ]),
  title: z.string().trim().min(1).max(220),
  description: z.string().max(6000),
  date: z.string().max(10),
  time: z.string().max(5),
  priority: z.enum(["High", "Normal", "Low", "Unknown"]),
  intent: z.enum(["Commitment", "Idea", "Information", "Uncertain"]),
  confidence: z.enum(["High", "Medium", "Low"]),
  related: z.string().max(220),
  details: z
    .array(
      z.strictObject({
        label: z.enum([
          "Organization",
          "Organizer",
          "Eligibility",
          "Requirements",
          "URL",
          "Start date",
          "End date",
          "Location",
          "End time",
          "Opportunity type",
          "Type",
          "Milestones",
          "Checklist",
          "Stack",
          "Platform",
          "Resources",
          "Repeat",
          "Preparation",
          "Tags",
          "Collection",
          "Follow up",
          "People",
        ]),
        value: z.string().max(2500),
      }),
    )
    .max(24),
});
export const suggestion = proposal.refine(
  (s) =>
    (!s.date || z.iso.date().safeParse(s.date).success) &&
    (!s.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)) &&
    s.details.every(({ label, value }) =>
      label === "URL"
        ? z.httpUrl().safeParse(value).success
        : ["Start date", "End date", "Follow up"].includes(label)
          ? z.iso.date().safeParse(value).success
          : true,
    ),
);
export type Suggestion = z.infer<typeof suggestion>;

export function canonical(v: string) {
  return v.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}
export function source(id: number, s: Suggestion) {
  return ["voice", id, s.category, canonical(s.title), s.date, s.time].join(
    ":",
  );
}
