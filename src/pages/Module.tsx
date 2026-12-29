import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { minutes } from "../lib/work";
import { Plus, ChevronLeft, ChevronRight, ArrowLeft } from "lucide-react";
import { names, item, paths, type Item } from "../lib/data";
import { useWork, statuses, dates, offset, occurs } from "../lib/work";
import { Input } from "../components/ui/input";
import { Settings } from "./Editor";
import Studio from "./Studio";
import Assistant from "./Assistant";
import Library from "../components/Library";
import Detail from "./Detail";
export default function Module({ page }: { page: number }) {
  const { items, editor, save, today, profile } = useWork(),
    go = useNavigate(),
    { pathname } = useLocation();
  const [q, Q] = useState(""),
    [view, V] = useState(page === 2 ? "Kanban" : page === 3 ? "Month" : "List"),
    [archived, A] = useState(false),
    [filter, F] = useState(""),
    [sort, S] = useState("Recent"),
    [undo, U] = useState<Item>(),
    [date, D] = useState(today);
  const detail = items.find(
    (x) => x.id === Number(pathname.split("/")[2]) && x.page === page,
  );
  if (page > 11) return <Settings />;
  if (detail) return <Detail key={detail.id} x={detail} />;
  if (page === 11) return <Assistant />;
  const related = items.filter(
    (x) => !x.archived && x.page === 2 && x.space === page,
  );
  const calendar = ["Month", "Week", "Day", "Calendar"].includes(view);
  const options = (x: Item) => [
    x.page === 2 ? statuses[x.status] : "",
    x.fields?.Stage,
    x.fields?.Priority,
    x.fields?.Favorite,
    names[x.space],
  ];
  const all = items.filter(
    (x) =>
      (x.page === page ||
        (page === 3 &&
          [2, 4, 5, 6, 7, 8].includes(x.page) &&
          (x.page === 2 ||
            x.date ||
            x.fields?.Expiration ||
            x.fields?.["Follow up"]))) &&
      !!x.archived === archived,
  );
  const data = all.filter(
    (x) =>
      JSON.stringify(x).toLowerCase().includes(q.toLowerCase()) &&
      (!filter || options(x).includes(filter)),
  );
  if (sort === "Title") data.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "Priority")
    data.sort(
      (a, b) =>
        ["High", "Normal", "Low"].indexOf(a.fields?.Priority || "Normal") -
        ["High", "Normal", "Low"].indexOf(b.fields?.Priority || "Normal"),
    );
  if (view === "Timeline" || sort === "Date")
    data.sort((a, b) =>
      (dates(a, today)[0] || "Undated").localeCompare(
        dates(b, today)[0] || "Undated",
      ),
    );
  function add(day = today) {
    editor({
      ...item(
        page,
        "",
        page >= 4 && page <= 8
          ? page
          : Math.max(
              4,
              names.indexOf(profile.fields?.["Default workspace"] || ""),
            ),
      ),
      date: [2, 3].includes(page) ? day : undefined,
    });
  }
  function move(e: React.DragEvent, patch: Partial<Item>) {
    e.preventDefault();
    const x = data.find(
      (v) => String(v.id) === e.dataTransfer.getData("text/plain"),
    );
    if (x) {
      U(x);
      void save({ ...x, ...patch });
    }
  }
  function row(x: Item) {
    return (
      <div
        className="record"
        draggable
        onDragStart={(e) => e.dataTransfer.setData("text/plain", String(x.id))}
        key={x.id}
      >
        <button
          className="label"
          onClick={() =>
            page === 1 ? editor(x) : go(paths[x.page] + "/" + x.id)
          }
        >
          <span>{x.title}</span>
          <p>
            {[
              x.page === 2
                ? statuses[x.status]
                : x.fields?.Stage || x.fields?.Type || names[x.page],
              x.fields?.Priority,
              dates(x, today)[0],
              x.time,
              x.page === 4 ? x.progress + "%" : "",
              x.fields?.Favorite === "Yes" ? "★" : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </button>
        <button onClick={() => editor(x)}>Edit</button>
        {page === 1 && (
          <button onClick={() => go(paths[1] + "/" + x.id)}>Open</button>
        )}
      </div>
    );
  }
  const count = view === "Day" ? 1 : view === "Week" ? 7 : 42;
  const anchor = count === 42 ? date.slice(0, 8) + "01" : date;
  const start =
    count === 1 ? date : offset(anchor, -new Date(anchor).getUTCDay());
  function step(n: number) {
    if (count !== 42) return D(offset(date, n * count));
    const d = new Date(anchor);
    d.setUTCMonth(d.getUTCMonth() + n);
    D(d.toISOString().slice(0, 10));
  }
  return (
    <>
      <div className="heading">
        <h1>{names[page]}</h1>
        {page !== 9 && (
          <button className="primary ml-auto" onClick={() => add()}>
            <Plus />
            New
          </button>
        )}
      </div>
      {page === 9 && <Studio />}
      <div className="toolbar">
        {(page === 2
          ? ["Kanban", "List", "Calendar", "Timeline"]
          : page === 3
            ? ["Month", "Week", "Day"]
            : []
        ).map((v) => (
          <button
            className={view === v ? "primary" : ""}
            key={v}
            onClick={() => V(v)}
          >
            {v}
          </button>
        ))}
        <Input
          aria-label="Search records"
          placeholder="Search…"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <select
          aria-label="Filter"
          value={filter}
          onChange={(e) => F(e.target.value)}
        >
          <option value="">All</option>
          {[...new Set(all.flatMap(options))].filter(Boolean).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => S(e.target.value)}
        >
          {["Recent", "Title", "Date", "Priority"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button onClick={() => A(!archived)}>
          {archived ? "Show active" : "Archive"}
        </button>
        {undo && (
          <button
            onClick={() => {
              void save(undo);
              U(undefined);
            }}
          >
            Undo move
          </button>
        )}
      </div>
      {page === 4 || page === 10 ? (
        <Library data={data} page={page} />
      ) : view === "Kanban" ? (
        <div className="board">
          {statuses.map((s, i) => (
            <article
              key={s}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => move(e, { status: i })}
            >
              <h2>{s}</h2>
              {data.filter((x) => x.status === i).map(row)}
              <button
                onClick={() => editor({ ...item(2), date: today, status: i })}
              >
                <Plus />
                Task
              </button>
            </article>
          ))}
        </div>
      ) : calendar ? (
        <article>
          <div className="heading">
            <button aria-label="Previous" onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <h2>{date.slice(0, 7)}</h2>
            <button aria-label="Next" onClick={() => step(1)}>
              <ChevronRight />
            </button>
            <button onClick={() => D(today)}>Today</button>
          </div>
          <div className={count === 1 ? "" : "calendar"}>
            {Array.from({ length: count }, (_, i) => {
              const d = offset(start, i);
              return (
                <div
                  className={today === d ? "today" : ""}
                  key={d}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => move(e, { date: d, day: 0 })}
                >
                  <button aria-label={"Add " + d} onClick={() => add(d)}>
                    {new Date(d + "T12:00").toLocaleDateString("en-US", {
                      weekday: "short",
                      day: "numeric",
                    })}
                  </button>
                  {data
                    .filter((x) => occurs(x, d, today))
                    .sort((a, b) => minutes(a) - minutes(b))
                    .map((x) => (
                      <button
                        className="event"
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData("text/plain", String(x.id))
                        }
                        onClick={() => editor(x)}
                        key={x.id}
                      >
                        {x.time} {x.fields?.["End time"]} {x.title}
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
        </article>
      ) : (
        <article>
          {!data.length && (
            <p>No matching entries. Create one to get started.</p>
          )}
          {view === "Timeline"
            ? [...new Set(data.map((x) => dates(x, today)[0]))].map((d) => (
                <div key={d}>
                  <h2>{d || "Undated"}</h2>
                  {data.filter((x) => dates(x, today)[0] === d).map(row)}
                </div>
              ))
            : data.map(row)}
          <Link className="mt-4" to="/">
            <ArrowLeft />
            Overview
          </Link>
        </article>
      )}
      {page >= 4 && page <= 8 && (
        <article className="mt-5">
          <h2>Related tasks</h2>
          {related.map(row)}
          <button onClick={() => editor({ ...item(2, "", page), date: today })}>
            <Plus />
            Add task
          </button>
        </article>
      )}
    </>
  );
}
