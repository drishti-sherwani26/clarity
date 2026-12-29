import { useWork, occurs, offset, minutes } from "../lib/work";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { Check, Plus, ArrowRight, Mic, Flag, SunMedium } from "lucide-react";
import { names, paths, icons, type Item } from "../lib/data";
import Landscape from "../components/Landscape";
import { Input } from "../components/ui/input";
export default function Overview({
  items,
  save,
  editor,
  capture,
}: {
  items: Item[];
  save: (x: Item) => void;
  editor: (x: Item) => void;
  capture: (s: string) => void;
}) {
  const [now, set] = useState(() => new Date()),
    reduce = useReducedMotion();
  useEffect(() => {
    const t = setInterval(() => set(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  const { profile, today } = useWork(),
    timeZone = profile.fields?.Timezone;
  const hour = +now.toLocaleTimeString("en-GB", { hour: "2-digit", timeZone }),
    list = (n: number) => items.filter((x) => x.page === n),
    tasks = list(2).filter((x) => occurs(x, today, today)),
    done = tasks.filter((x) => x.status === 4).length;
  function card(p: number, title: string, data = list(p), kind = "") {
    const Icon = kind === "due" ? Flag : icons[p];
    if (profile.fields?.["Hide " + title] === "Yes") return null;
    return (
      <article>
        <div className="heading">
          <Icon />
          <h2>{title}</h2>
          {kind === "focus" ? (
            <b className="ml-auto">
              {done} of {tasks.length} done
            </b>
          ) : (
            <Link
              className="ml-auto"
              aria-label={"Open " + names[p]}
              to={paths[p]}
            >
              <ArrowRight />
            </Link>
          )}
        </div>
        {!data.length && (
          <Link className="gentle" to={paths[p]}>
            {kind === "focus"
              ? "Choose a task for today"
              : kind === "due"
                ? "No deadlines coming up"
                : p === 4
                  ? "Add your first course"
                  : p === 7
                    ? "Start a project"
                    : p === 3
                      ? "Plan a time block"
                      : "Write your first note"}
            <ArrowRight />
          </Link>
        )}
        {data.slice(0, 6).map((x) => {
          const Badge = icons[x.space],
            d = new Date((x.date || offset(today, x.day)) + "T12:00:00");
          return (
            <div className={"row c" + x.space + " " + kind} key={x.id}>
              {kind === "focus" ? (
                <button
                  aria-label={"Complete " + x.title}
                  role="checkbox"
                  aria-checked={x.status === 4}
                  onClick={() => save({ ...x, status: x.status === 4 ? 1 : 4 })}
                >
                  {x.status === 4 && <Check />}
                </button>
              ) : kind === "due" ? (
                <time>
                  {d.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </time>
              ) : p === 3 ? (
                <time>{x.time}</time>
              ) : (
                <i>
                  <Badge />
                </i>
              )}
              <button className="label" onClick={() => editor(x)}>
                {x.title}
                {[7, 10].includes(p) && <p>{x.body}</p>}
              </button>
              {kind === "focus" && <em>{names[x.space]}</em>}
              {p === 4 && (
                <>
                  <progress max="100" value={x.progress} />
                  <small>{x.progress}%</small>
                </>
              )}
            </div>
          );
        })}
      </article>
    );
  }
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="hero">
        <Landscape />
        <div className="relative">
          <p>
            <SunMedium />
            {now.toLocaleDateString("en-US", {
              timeZone,
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
          <h1>
            Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"},{" "}
            {profile.title}.
          </h1>
          <p>Less noise. More direction.</p>
        </div>
      </div>
      <form
        className="capture"
        onSubmit={(e) => {
          e.preventDefault();
          const title = String(
            new FormData(e.currentTarget).get("idea"),
          ).trim();
          if (title) capture(title);
        }}
      >
        <Plus />
        <Input
          name="idea"
          required
          aria-label="Capture idea"
          placeholder="Capture a task, idea, or opportunity…"
          className="border-0 px-0"
        />
        <button aria-label="Save to inbox">
          Save to inbox
          <ArrowRight />
        </button>
      </form>
      <div className="widgets">
        <div>
          {card(2, "Today’s focus", tasks, "focus")}
          {card(
            2,
            "Upcoming deadlines",
            items
              .filter(
                (x) =>
                  [2, 4, 5, 6, 7, 8].includes(x.page) &&
                  x.status !== 4 &&
                  (x.date || offset(today, x.day)) > today,
              )
              .sort((a, b) =>
                (a.date || offset(today, a.day)).localeCompare(
                  b.date || offset(today, b.day),
                ),
              ),
            "due",
          )}
          {card(
            7,
            "Active projects",
            list(7).filter(
              (x) => !["Completed", "Idea"].includes(x.fields?.Stage || ""),
            ),
          )}
        </div>
        <div>
          {card(
            3,
            "Daily agenda",
            list(3)
              .filter((x) => occurs(x, today, today))
              .sort((a, b) => minutes(a) - minutes(b)),
            "agenda",
          )}
          <Link className="studio" to={paths[9]}>
            <i>
              <Mic />
            </i>
            <div>
              <h2>AI Recording Studio</h2>
              <span>
                Start recording <ArrowRight />
              </span>
            </div>
            <div className="wave" aria-hidden>
              {Array.from({ length: 26 }, (_, i) => (
                <u
                  key={i}
                  style={{ height: 6 + Math.sin(i * 7) ** 2 * (40 - i) }}
                />
              ))}
            </div>
          </Link>
          {card(4, "Learning journey")}
          {card(10, "Recent knowledge")}
        </div>
      </div>
    </motion.div>
  );
}
