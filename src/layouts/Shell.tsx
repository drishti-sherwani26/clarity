import { lazy, Suspense, useState, useRef, useEffect } from "react";
import {
  NavLink,
  Link,
  useLocation,
  useNavigate,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import {
  BookOpenCheck,
  PanelLeft,
  Menu,
  Sun,
  Moon,
  Plus,
  X,
  Search,
  Sparkles,
} from "lucide-react";
import { names, icons, paths, seed, item, type Item } from "../lib/data";

import { Input } from "../components/ui/input";
import Overview from "../pages/Overview";
import {
  Context,
  api,
  fresh,
  iso,
  useNotice,
  dropDemo,
  identity,
  type Workspace,
} from "../lib/work";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Editor, Settings } from "../pages/Editor";
import Module from "../pages/Module";
import Assistant from "../pages/Assistant";
import { set, del, get } from "idb-keyval";
const Academics = lazy(() => import("../pages/Academics"));
export default function Shell({
  uid,
  initial,
  display,
  services,
}: {
  uid: string;
  initial?: Item[];
  display?: string;
  services: Workspace["services"];
}) {
  const demo = uid === "demo",
    client = useQueryClient();
  const [items, update] = useState<Item[]>(() =>
    !demo
      ? (initial ?? [])
      : (JSON.parse(localStorage.getItem("clarity.v1") || "null") ?? seed),
  );
  const current = useRef(items);
  const [hits, Hits] = useState<number[]>();
  const stored = items.find((x) => x.page === 13);
  const profile = stored ?? {
    ...item(13, demo ? "Drishti" : display || ""),
    id: 9007199254740990,
    user: true,
    fields: {
      Timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      Theme:
        demo && localStorage.getItem("clarity.dark") === "true"
          ? "Dark"
          : "Light",
    },
  };
  const dark = profile.fields?.Theme === "Dark",
    theme = (val: boolean) =>
      save({
        ...profile,
        fields: { ...profile.fields, Theme: val ? "Dark" : "Light" },
      });
  const { message, show } = useNotice();
  const [offline, O] = useState(!navigator.onLine),
    [assistant, Ask] = useState<Item>(),
    [filter, F] = useState(""),
    [clock, Tick] = useState(new Date());
  const today = iso(profile.fields?.Timezone, clock);
  const [compact, toggle] = useState(false),
    [draft, edit] = useState<Item | null>(null),
    [mode, open] = useState(""),
    [query, search] = useState("");
  const modal = useRef<HTMLDialogElement>(null),
    go = useNavigate(),
    { pathname } = useLocation(),
    page = paths.indexOf("/" + pathname.split("/")[1]);
  const transcripts = useQuery({
    queryKey: ["jobs", uid],
    enabled: !demo && mode === "Search",
    queryFn: () =>
      api<{ entry_id: number; result?: { segments: { text: string }[] } }[]>(
        uid,
        "/jobs",
      ),
  });
  const inbox = items.filter((x) => x.page === 1 && !x.archived);
  function close() {
    Hits(undefined);
    open("");
    search("");
    F("");
  }
  function editor(x: Item) {
    edit(
      !x.user && x.id >= 0 && [2, 3].includes(x.page) && !x.date
        ? {
            ...x,
            date: new Date(Date.parse(today) + x.day * 86400000)
              .toISOString()
              .slice(0, 10),
          }
        : x,
    );
    open(
      x.id < 0
        ? x.page === 1
          ? "Quick capture"
          : "New " + names[x.page]
        : "Edit entry",
    );
  }
  function ask(x?: Item) {
    Ask(x);
    open("AI Assistant");
  }
  function commit(next: Item[]) {
    if (demo) localStorage.setItem("clarity.v1", JSON.stringify(next));
    else client.setQueryData(["entries", uid], next);
    current.current = next;
    update(next);
  }
  async function save(x: Item) {
    if (
      x.page === 2 &&
      x.status === 4 &&
      x.fields?.Repeat &&
      current.current.find((v) => v.id === x.id)?.status !== 4
    ) {
      const completed = x.date || today;
      const d = new Date(completed + "T12:00Z");
      if (x.fields.Repeat === "Monthly") d.setUTCMonth(d.getUTCMonth() + 1);
      else
        d.setUTCDate(d.getUTCDate() + (x.fields.Repeat === "Weekly" ? 7 : 1));
      x = {
        ...x,
        status: 1,
        date: d.toISOString().slice(0, 10),
        fields: {
          ...x.fields,
          "Completed occurrences":
            (x.fields["Completed occurrences"] || "") + " " + completed,
        },
      };
    }
    if (
      x.page === 4 &&
      x.progress !== current.current.find((v) => v.id === x.id)?.progress
    )
      x = {
        ...x,
        fields: {
          ...x.fields,
          History: (
            (x.fields?.History || "") +
            "\n" +
            today +
            " · " +
            x.progress +
            "%"
          ).trim(),
        },
      };
    const value = x.id < 0 ? { ...x, id: fresh(x.page).id, user: true } : x;
    try {
      if (
        value.source &&
        current.current.some(
          (v) => v.source === value.source && v.id !== value.id,
        )
      )
        throw Error("Already approved.");
      if (!demo) await api(uid, "/entries", "PUT", value);
      const exists = current.current.some((v) => v.id === value.id);
      commit(
        exists && value.page !== 10 && value.page !== 11
          ? current.current.map((v) => (v.id === value.id ? value : v))
          : [value, ...current.current.filter((v) => v.id !== value.id)],
      );
      show("");
      return true;
    } catch (err) {
      if (!demo && x.page === 2) {
        await set("draft:" + uid, value);
        show("Task saved as a local draft. Reopen Task Board to retry.");
      } else show((err as Error).message);
      return false;
    }
  }
  async function remove(x: Item) {
    try {
      if (!demo) await api(uid, "/entries/" + x.id, "DELETE");
      else if (x.file) await dropDemo(x.file);
      commit(current.current.filter((v) => v.id !== x.id));
      if (x.page === 9) client.removeQueries({ queryKey: ["jobs", uid] });
      close();
    } catch {
      show("Unable to delete. Please retry.");
    }
  }
  async function capture(title: string) {
    if (await save(item(1, title))) go(paths[1]);
  }
  useEffect(() => {
    const net = () => O(!navigator.onLine),
      key = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "k") {
          e.preventDefault();
          open("Search");
        }
      };
    const timer = setInterval(() => Tick(new Date()), 30000);
    window.addEventListener("offline", net);
    window.addEventListener("online", net);
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(timer);
      window.removeEventListener("offline", net);
      window.removeEventListener("online", net);
      window.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    if (page === 2 && !demo)
      get<Item>("draft:" + uid).then((x) => {
        if (x) {
          edit(x);
          open("Retry task draft");
        }
      });
  }, [page, uid, demo]);
  useEffect(() => {
    close();
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    if (mode) modal.current?.showModal();
    else modal.current?.close();
  }, [mode]);
  const links = names.map((name, i) => {
    const Icon = icons[i];
    return (
      <div key={name} className={"nav" + i}>
        {[0, 4, 9].includes(i) && (
          <small>
            {i === 0 ? "General" : i === 4 ? "Workspaces" : "Knowledge"}
          </small>
        )}
        <NavLink aria-label={name} title={name} onClick={close} to={paths[i]}>
          {i === 13 ? (
            <>
              {!demo && identity()?.user?.picture ? (
                <img
                  referrerPolicy="no-referrer"
                  className="avatar"
                  alt=""
                  src={identity()?.user?.picture}
                />
              ) : (
                <b className="avatar">{profile.title.slice(0, 1)}</b>
              )}
              <span>{profile.title}</span>
            </>
          ) : (
            <>
              <Icon />
              <span>{name}</span>
              {i === 1 && <b>{inbox.length}</b>}
            </>
          )}
        </NavLink>
      </div>
    );
  });
  links.splice(
    5,
    0,
    <div key="academics">
      <NavLink
        aria-label="Academics"
        title="Academics"
        onClick={close}
        to="/academics"
      >
        <BookOpenCheck />
        <span>Academics</span>
      </NavLink>
    </div>,
  );
  const context = {
    uid,
    items,
    today,
    profile,
    receiveEntry: (chat: Item) =>
      commit([chat, ...current.current.filter((x) => x.id !== chat.id)]),
    save,
    remove,
    editor,
    ask,
    services,
  };
  if (!demo && !stored)
    return (
      <Context.Provider value={context}>
        <div className="auth">
          <Settings onboarding />
          <p>{message}</p>
        </div>
      </Context.Provider>
    );
  return (
    <Context.Provider value={context}>
      <div className={(dark ? "dark " : "") + (compact ? "compact" : "")}>
        <aside>
          <Link className="brand" to="/" aria-label="Clarity home">
            <svg viewBox="0 0 40 40">
              {Array.from({ length: 8 }, (_, i) => (
                <ellipse
                  key={i}
                  cx="20"
                  cy="10"
                  rx="4.5"
                  ry="10"
                  fill="#9986b2"
                  transform={"rotate(" + i * 45 + " 20 20)"}
                />
              ))}
            </svg>
            <span>Clarity</span>
          </Link>
          {links}
        </aside>
        <main>
          <header>
            <button
              className="collapseBtn"
              aria-label="Toggle sidebar"
              onClick={() => toggle(!compact)}
            >
              <PanelLeft />
            </button>
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => open("Menu")}
            >
              <Menu />
            </button>
            <strong>
              {pathname === "/academics" ? "Academics" : names[page]}
            </strong>
            <div className="ml-auto flex items-center gap-2">
              {demo && <small>Demo</small>}
              <button aria-label="Ask AI" onClick={() => ask()}>
                <Sparkles />
              </button>
              <button aria-label="Search" onClick={() => open("Search")}>
                <Search />
              </button>
              <button aria-label="Switch theme" onClick={() => theme(!dark)}>
                {dark ? <Sun /> : <Moon />}
              </button>
              <button
                className="primary"
                aria-label="Quick capture"
                onClick={() => editor(item(1))}
              >
                <Plus />
                <span>Quick capture</span>
              </button>
            </div>
          </header>
          {offline && (
            <p role="status">Offline · Network services unavailable</p>
          )}
          {message && (
            <button role="alert" onClick={() => show("")}>
              {message}
            </button>
          )}
          <section>
            <Routes>
              <Route
                path="/"
                element={
                  <Overview
                    {...{
                      items: items.filter((x) => !x.archived),
                      save,
                      capture,
                      editor,
                    }}
                  />
                }
              />

              <Route
                path="/academics"
                element={
                  <Suspense fallback={<p>Loading Academics…</p>}>
                    <Academics />
                  </Suspense>
                }
              />
              {paths.slice(1).map((path, i) => (
                <Route
                  key={path}
                  path={path + "/*"}
                  element={<Module key={path} page={i + 1} />}
                />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </section>
        </main>
        <dialog
          className={mode === "AI Assistant" ? "assistantDrawer" : ""}
          ref={modal}
          onCancel={close}
          aria-label={mode}
        >
          <div className="heading">
            <h2>{mode}</h2>
            <button aria-label="Close" className="ml-auto" onClick={close}>
              <X />
            </button>
          </div>
          {message && <p role="alert">{message}</p>}
          {mode === "Menu" ? (
            links
          ) : mode === "Search" ? (
            <>
              <Input
                aria-label="Search entries"
                placeholder="Search all entries"
                value={query}
                onChange={(e) => {
                  Hits(undefined);
                  search(e.target.value);
                }}
              />
              {!demo && (
                <div className="toolbar">
                  <button
                    disabled={!query}
                    onClick={() =>
                      api<Item[]>(
                        uid,
                        "/entries?q=" + encodeURIComponent(query),
                      )
                        .then((rows) => Hits(rows.map((v) => v.id)))
                        .catch((e) => show(e.message))
                    }
                  >
                    Full text
                  </button>
                  {services.semantic && (
                    <button
                      disabled={!query}
                      onClick={() =>
                        api<{ id: number }[]>(uid, "/similar", "POST", {
                          query,
                        })
                          .then((rows) => Hits(rows.map((v) => v.id)))
                          .catch((e) => show(e.message))
                      }
                    >
                      Semantic search
                    </button>
                  )}
                </div>
              )}
              <select
                aria-label="Category"
                value={filter}
                onChange={(e) => F(e.target.value)}
              >
                <option value="">All categories</option>
                {names.slice(1, 12).map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
              {items
                .filter(
                  (x) =>
                    x.page < 12 &&
                    (!filter || names[x.page] === filter) &&
                    (hits
                      ? hits.includes(x.id)
                      : JSON.stringify(x)
                          .toLowerCase()
                          .includes(query.toLowerCase()) ||
                        (x.page === 9 &&
                          transcripts.data?.some(
                            (j) =>
                              j.entry_id === x.id &&
                              j.result?.segments.some((s) =>
                                s.text
                                  .toLowerCase()
                                  .includes(query.toLowerCase()),
                              ),
                          ))),
                )
                .map((x) => (
                  <button
                    className="entry"
                    key={x.id}
                    onClick={() => {
                      close();
                      go(paths[x.page] + "/" + x.id);
                    }}
                  >
                    {x.title}
                    <small>{names[x.page]}</small>
                  </button>
                ))}
            </>
          ) : mode === "AI Assistant" ? (
            <Assistant context={assistant} />
          ) : mode && draft ? (
            <Editor
              key={draft.id}
              initial={draft}
              close={() => {
                close();
                if (draft.page === 2) void del("draft:" + uid);
                if (draft.id < 0 && draft.page === 1) go(paths[1]);
              }}
            />
          ) : null}
        </dialog>
      </div>
    </Context.Provider>
  );
}
