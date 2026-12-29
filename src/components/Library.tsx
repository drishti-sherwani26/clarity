import { useState } from "react";
import {
  Folder,
  Star,
  GraduationCap,
  ExternalLink,
  BookOpen,
  ArrowUpRight,
} from "lucide-react";
import { Link } from "react-router-dom";
import { type Item, paths } from "../lib/data";
import { useWork } from "../lib/work";
export default function Library({
  page,
  data,
}: {
  page: number;
  data: Item[];
}) {
  const { today, editor, save } = useWork(),
    [collection, C] = useState(""),
    [favorites, F] = useState(false);
  const learning = page === 4;
  const folder = (x: Item) => x.fields?.Collection || "Unfiled";
  const visible = learning
    ? data
    : data.filter(
        (x) =>
          (!collection || folder(x) === collection) &&
          (!favorites || x.fields?.Favorite === "Yes"),
      );
  return (
    <>
      {!learning && (
        <div className="shelves toolbar">
          <button
            aria-pressed={!collection && !favorites}
            onClick={() => {
              C("");
              F(false);
            }}
          >
            <BookOpen />
            All notes
          </button>
          <button aria-pressed={favorites} onClick={() => F(!favorites)}>
            <Star />
            Favorites
          </button>
          {[...new Set(data.map(folder))].map((s) => (
            <button
              key={s}
              aria-pressed={collection === s}
              onClick={() => C(collection === s ? "" : s)}
            >
              <Folder />
              {s}
            </button>
          ))}
        </div>
      )}
      {!visible.length && (
        <article>
          <h2>
            {learning
              ? "What would you like to learn?"
              : "A place for your notes"}
          </h2>
          <p>
            {data.length
              ? "Try another collection or filter."
              : learning
                ? "Add a course, then check off modules as you go."
                : "Save a thought, a reference or your first seminar notes."}
          </p>
        </article>
      )}
      <div className="collection">
        {visible.map((x) => {
          const f = x.fields || {},
            milestones = (f.Milestones || f.Modules || "")
              .split("\n")
              .filter(Boolean);
          return (
            <article key={x.id}>
              <div className="heading">
                <i>{learning ? <GraduationCap /> : <Folder />}</i>
                <small>
                  {learning ? f.Platform || f.Type || "Course" : folder(x)}
                </small>
                {learning ? (
                  <b className="ml-auto">{x.progress}%</b>
                ) : (
                  <button
                    aria-label={"Favorite " + x.title}
                    aria-pressed={f.Favorite === "Yes"}
                    className="ml-auto"
                    onClick={() =>
                      save({
                        ...x,
                        fields: {
                          ...f,
                          Favorite: f.Favorite === "Yes" ? "No" : "Yes",
                        },
                      })
                    }
                  >
                    <Star
                      fill={f.Favorite === "Yes" ? "currentColor" : "none"}
                    />
                  </button>
                )}
              </div>
              <Link to={paths[page] + "/" + x.id}>
                <h2>{x.title}</h2>
                <ArrowUpRight className="ml-auto" />
              </Link>
              {learning && (
                <progress aria-label={x.title} max={100} value={x.progress} />
              )}
              <p>
                {learning && milestones.length
                  ? milestones.find((s) => !s.startsWith("[x] ")) ||
                    "Milestones complete"
                  : x.body || "Add notes and resources"}
              </p>
              {learning && f.Expiration && (
                <small>
                  {f.Expiration < today ? "Expired" : "Access ends"} ·{" "}
                  {f.Expiration}
                </small>
              )}
              {!learning && f.Tags && <b>{f.Tags}</b>}
              <div className="foot">
                {learning && /^https?:\/\//i.test(f.URL) && (
                  <a href={f.URL} target="_blank" rel="noreferrer">
                    Resource
                    <ExternalLink />
                  </a>
                )}
                <button className="ml-auto" onClick={() => editor(x)}>
                  Edit
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
