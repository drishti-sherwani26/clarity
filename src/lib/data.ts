import {
  LayoutGrid,
  Inbox,
  SquareCheckBig,
  CalendarDays,
  GraduationCap,
  BriefcaseBusiness,
  Trophy,
  FolderKanban,
  Heart,
  AudioLines,
  BookOpen,
  Sparkles,
  Settings,
  UserRound,
} from "lucide-react";
export const names = [
  "Overview",
  "Smart Inbox",
  "Task Board",
  "Calendar",
  "Learning",
  "Opportunities",
  "Hackathons",
  "Projects",
  "Personal",
  "Recording Studio",
  "Knowledge Vault",
  "AI Assistant",
  "Settings",
  "Profile",
];
export const icons = [
  LayoutGrid,
  Inbox,
  SquareCheckBig,
  CalendarDays,
  GraduationCap,
  BriefcaseBusiness,
  Trophy,
  FolderKanban,
  Heart,
  AudioLines,
  BookOpen,
  Sparkles,
  Settings,
  UserRound,
];
export const paths = names.map((n, i) =>
  i ? "/" + n.toLowerCase().replaceAll(" ", "-") : "/",
);
export type Item = {
  id: number;
  title: string;
  page: number;
  space: number;
  body: string;
  status: number;
  time: string;
  day: number;
  progress: number;
  user?: boolean;
  fields?: Record<string, string>;
  date?: string;
  file?: string;
  archived?: boolean;
  source?: string;
};
export function item(
  page: number,
  title = "",
  space = 4,
  body = "",
  time = "",
  day = 0,
  status = 1,
  progress = 0,
): Item {
  return { id: -1, page, title, space, body, time, day, status, progress };
}
export const seed = [
  item(
    2,
    "Finalize CodeBuild pitch deck",
    6,
    "Polish the impact slide and add the demo link.",
    "10:00 AM",
    0,
    2,
  ),
  item(
    2,
    "Solve 3 sliding window problems",
    4,
    "Striver A2Z · Arrays",
    "12:30 PM",
  ),
  item(
    2,
    "Update portfolio case study",
    7,
    "Add architecture diagrams.",
    "3:00 PM",
  ),
  item(
    2,
    "Apply for software engineering internship",
    5,
    "Attach résumé and portfolio.",
    "5:00 PM",
  ),
  item(
    2,
    "Review DBMS lecture notes",
    4,
    "Normalization and keys",
    "8:30 AM",
    0,
    4,
  ),
  item(
    2,
    "CodeBuild submission",
    6,
    "Upload the final presentation.",
    "6:00 PM",
    1,
  ),
  item(
    2,
    "Microsoft AI credential assessment",
    4,
    "Review practice questions.",
    "2:00 PM",
    3,
  ),
  item(2, "Summer internship application", 5, "Check eligibility.", "", 5, 0),
  item(3, "Database Systems lecture", 4, "Room 204", "9:00 AM"),
  item(
    3,
    "CodeBuild team sync",
    6,
    "Review pitch deck · Google Meet",
    "11:30 AM",
  ),
  item(3, "Deep work · Portfolio", 7, "Focus block", "2:00 PM"),
  item(3, "Evening walk", 8, "Campus trail", "5:30 PM"),
  item(
    1,
    "Microsoft Learn student challenge",
    4,
    "Check the credentials available through Microsoft Learn.",
  ),
  item(
    1,
    "CodeBuild team notes",
    6,
    "Prepare a walkthrough and check the submission format.",
  ),
  item(
    1,
    "Summer internship opening",
    5,
    "Ask the placement cell about application requirements.",
  ),
  item(4, "Microsoft credentials", 4, "Azure AI Fundamentals", "", 0, 1, 50),
  item(4, "AWS Skill Builder", 4, "Cloud foundations", "", 0, 1, 65),
  item(4, "Striver A2Z DSA", 4, "Arrays and sliding windows", "", 0, 1, 42),
  item(4, "AI/ML engineering", 4, "Model evaluation", "", 0, 1, 28),
  item(5, "Software engineering internship", 5, "Preparing · Update résumé"),
  item(6, "CodeBuild", 6, "Team Nova · Campus navigation app"),
  item(7, "Personal portfolio", 7, "Next.js · Case studies and contact page"),
  item(7, "Campus Compass", 7, "Accessible route planning for students"),
  item(8, "Weekly reflection", 8, "What made learning easier this week?"),
  item(
    10,
    "Microsoft AI for All seminar",
    4,
    "Sample notes · Responsible AI\n\nEvaluate outputs for fairness and reliability. Document model limitations.\n\nFollow up with the Microsoft Learn assessment.",
  ),
  item(
    10,
    "CodeBuild team meeting",
    7,
    "Review the walkthrough and prepare pitch slides.",
  ),
  item(
    10,
    "Database normalization",
    4,
    "Third normal form removes transitive dependencies on keys.",
  ),
].map((v, id) => ({ ...v, id }));
