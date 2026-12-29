import Notes from "../components/Notes";
import { SendToNotionButton } from "../components/Notion";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { sendEvent } from "../lib/google";
import Markdown from "react-markdown";
import { ArrowLeft } from "lucide-react";
import { names, item, paths, type Item } from "../lib/data";
import { useWork, api, fileUrl, download, useNotice } from "../lib/work";
import { Session } from "./Studio";
export default function Detail({ x }: { x: Item }) {
  const { uid, profile, services, items, editor, ask, save, today } = useWork(),
    [body, B] = useState(x.body),
    [href, H] = useState(""),
    { show } = useNotice();
  const note = x.page === 10;
  useEffect(() => {
    if (document.activeElement?.getAttribute("aria-label") !== "Markdown notes")
      B(x.body);
  }, [x.body]);
  useEffect(() => {
    let link = "";
    if (x.file && x.page !== 9)
      fileUrl(uid, x.file)
        .then((v) => {
          link = v;
          H(v);
        })
        .catch(() => show("Attachment unavailable"));
    return () => URL.revokeObjectURL(link);
  }, [x.file, x.page, uid, show]);
  const links = items.filter(
    (v) =>
      v.id !== x.id &&
      (Object.values(v.fields || {}).includes(String(x.id)) ||
        Object.values(x.fields || {}).includes(String(v.id))),
  );
  return (
    <article className="detail">
      <Link to={paths[x.page]}>
        <ArrowLeft />
        {names[x.page]}
      </Link>
      <h1>{x.title}</h1>
      <div className="toolbar">
        <button className="primary" onClick={() => editor(x)}>
          Edit
        </button>
        <button onClick={() => ask(x)}>Ask AI</button>
        <button
          onClick={() =>
            editor({
              ...item(2, "", x.space),
              date: today,
              fields: {
                [x.page === 10 ? "Note" : x.page === 7 ? "Project" : "Related"]:
                  String(x.id),
              },
            })
          }
        >
          Related task
        </button>
        {x.page === 3 && import.meta.env.VITE_GOOGLE_CALENDAR_CLIENT_ID && (
          <button
            onClick={() =>
              sendEvent(x, profile.fields?.Timezone || "UTC", today).catch(
                (e) => show(e.message),
              )
            }
          >
            Add to Google Calendar
          </button>
        )}
        {services.semantic && (
          <button
            onClick={() =>
              api(uid, "/similar", "POST", { id: x.id })
                .then(() => show("Indexed"))
                .catch((e) => show(e.message))
            }
          >
            Send text for semantic indexing
          </button>
        )}
        {href && (
          <a href={href} download>
            Download attachment
          </a>
        )}
        {note && (
          <>
            <button
              onClick={() =>
                download("# " + x.title + "\n\n" + body, "note.md")
              }
            >
              Markdown
            </button>
            <button onClick={() => window.print()}>Print / PDF</button>
            <SendToNotionButton entryId={x.id} />
          </>
        )}
      </div>
      {note && <Notes x={x} body={body} change={B} />}
      <div className="prose">
        <Markdown
          components={{ strong: ({ children }) => <mark>{children}</mark> }}
          skipHtml
          disallowedElements={["img"]}
        >
          {body}
        </Markdown>
      </div>
      {x.page === 9 && <Session x={x} />}
      {x.fields?.Type === "Habit" && (
        <button
          onClick={() =>
            save({
              ...x,
              fields: {
                ...x.fields,
                "Days completed": [
                  ...new Set([
                    ...(x.fields?.["Days completed"] || "")
                      .split(" ")
                      .filter(Boolean),
                    today,
                  ]),
                ].join(" "),
              },
            })
          }
        >
          Mark today complete
        </button>
      )}
      {Object.entries(x.fields || {})
        .filter(([k, v]) => v && !["Segments", "Analysis"].includes(k))
        .map(([k, v]) => (
          <div className="py-2" key={k}>
            <b>{k}</b>
            {["Checklist", "Subtasks", "Modules", "Milestones"].includes(k) ? (
              v.split("\n").map((line, i, lines) => (
                <label className="row" key={i}>
                  <input
                    type="checkbox"
                    checked={line.startsWith("[x] ")}
                    onChange={(e) => {
                      lines[i] = e.target.checked
                        ? "[x] " + line
                        : line.slice(4);
                      void save({
                        ...x,
                        fields: { ...x.fields, [k]: lines.join("\n") },
                        progress:
                          k === "Modules"
                            ? Math.round(
                                (lines.filter((s) => s.startsWith("[x] "))
                                  .length /
                                  lines.length) *
                                  100,
                              )
                            : x.progress,
                      });
                    }}
                  />
                  {line.replace(/^\[x\] /, "")}
                </label>
              ))
            ) : (
              <p>{links.find((l) => String(l.id) === v)?.title || v}</p>
            )}
          </div>
        ))}
      {links.map((v) => (
        <Link key={v.id} to={paths[v.page] + "/" + v.id}>
          {v.title}
        </Link>
      ))}
    </article>
  );
}
