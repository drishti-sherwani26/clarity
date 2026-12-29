import { useState, useEffect } from "react";
import { Input } from "../components/ui/input";
import { names, type Item } from "../lib/data";
import {
  useWork,
  statuses,
  api,
  identity,
  leave,
  signOut,
  googleId,
  fileUrl,
  download,
  upload,
  useNotice,
} from "../lib/work";
import ImportDemo from "../components/ImportDemo";
import { NotionSettingsCard } from "../components/Notion";
import { useQueryClient } from "@tanstack/react-query";
import { del, delMany, keys } from "idb-keyval";
export const fields: Record<number, string[]> = {
  1: ["Source", "Tags"],
  2: [
    "Priority",
    "Scheduled",
    "Minutes",
    "Tags",
    "Project",
    "Note",
    "Dependency",
    "Subtasks",
    "Repeat",
  ],
  3: ["End time", "Repeat", "Location"],
  4: [
    "Type",
    "Platform",
    "URL",
    "Enrollment",
    "Expiration",
    "Modules",
    "Milestones",
    "Note",
  ],
  5: [
    "Opportunity type",
    "Stage",
    "Organization",
    "URL",
    "Eligibility",
    "Requirements",
    "Documents",
    "Preparation",
    "Follow up",
    "Interview stages",
  ],
  6: [
    "Start date",
    "Organizer",
    "Team",
    "Members and roles",
    "Problem",
    "Brainstorming",
    "Stack",
    "Milestones",
    "Repository",
    "Checklist",
    "Results",
    "Retrospective",
  ],
  7: [
    "Stage",
    "Problem",
    "Solution",
    "Stack",
    "Milestones",
    "Resources",
    "Architecture",
    "Repository",
    "Retrospective",
  ],
  8: ["Type", "Repeat", "Days completed"],
  9: ["Category", "Tags"],
  10: ["Collection", "Tags", "Favorite", "Note", "Project"],
  13: [
    "Use",
    "Goals",
    "Workspaces",
    "Timezone",
    "Theme",
    "Default workspace",
    "Notifications",
  ],
};
export const options: Record<string, string[]> = {
  Priority: ["High", "Normal", "Low"],
  Repeat: ["Daily", "Weekly", "Monthly"],
  Use: ["Student", "Professional", "Personal"],
  Theme: ["Light", "Dark"],
  Favorite: ["Yes", "No"],
  Notifications: ["Dashboard", "Off"],
  Timezone: Intl.supportedValuesOf("timeZone").concat("UTC"),
  "Default workspace": names.slice(4, 9),
};
export function Fields({ x, set }: { x: Item; set: (x: Item) => void }) {
  const { items } = useWork();
  return (
    <>
      {fields[x.page]?.map((k) => {
        const choices =
          k === "Type"
            ? x.page === 4
              ? ["Course", "Certification", "Roadmap", "Skill", "Resource"]
              : ["Goal", "Habit", "Journal", "Commitment", "Weekly reflection"]
            : k === "Stage"
              ? x.page === 5
                ? [
                    "Discovered",
                    "Interested",
                    "Preparing",
                    "Applied",
                    "Interview",
                    "Accepted",
                    "Rejected",
                  ]
                : ["Idea", "Active", "Completed"]
              : options[k];
        const ref = (
          { Note: 10, Project: 7, Dependency: 2 } as Record<string, number>
        )[k];
        const value = x.fields?.[k] || "";
        const change = (v: string) =>
          set({ ...x, fields: { ...x.fields, [k]: v } });
        return (
          <label key={k}>
            {k}
            {choices || ref ? (
              <select
                value={value}
                onChange={(e) => change(e.target.value)}
                required={k === "Timezone"}
              >
                <option value="">Select…</option>
                {choices
                  ? choices.map((v) => <option key={v}>{v}</option>)
                  : items
                      .filter((v) => v.page === ref && v.id !== x.id)
                      .map((v) => (
                        <option value={v.id} key={v.id}>
                          {v.title}
                        </option>
                      ))}
              </select>
            ) : [
                "Subtasks",
                "Modules",
                "Milestones",
                "Checklist",
                "Members and roles",
              ].includes(k) ? (
              <textarea
                placeholder="One per line"
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            ) : (
              <Input
                type={
                  [
                    "Start date",
                    "Scheduled",
                    "Enrollment",
                    "Expiration",
                    "Follow up",
                  ].includes(k)
                    ? "date"
                    : k === "Minutes"
                      ? "number"
                      : k === "End time"
                        ? "time"
                        : k === "URL" || k === "Repository"
                          ? "url"
                          : "text"
                }
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            )}
          </label>
        );
      })}
    </>
  );
}
export function Editor({
  initial,
  close,
}: {
  initial: Item;
  close: () => void;
}) {
  const [x, set] = useState(initial),
    [file, F] = useState<File>(),
    [busy, B] = useState(false);
  const { uid, save, remove, today } = useWork(),
    { show } = useNotice();
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        B(true);
        try {
          const value = {
            ...x,
            title: x.title.trim(),
            file: file ? await upload(uid, file) : x.file,
          };
          if (await save(value)) close();
        } catch (err) {
          show((err as Error).message);
        } finally {
          B(false);
        }
      }}
    >
      <label>
        Title
        <Input
          required
          maxLength={5000}
          value={x.title}
          onChange={(e) => set({ ...x, title: e.target.value })}
        />
      </label>
      <label>
        Notes
        <textarea
          rows={5}
          value={x.body}
          onChange={(e) => set({ ...x, body: e.target.value })}
        />
      </label>
      {initial.page === 1 && (
        <label>
          Save as
          <select
            value={x.page}
            onChange={(e) => set({ ...x, page: +e.target.value })}
          >
            {[1, 2, 10, 7, 5].map((n) => (
              <option key={n} value={n}>
                {names[n]}
              </option>
            ))}
          </select>
        </label>
      )}
      {[2, 3, 4, 5, 6, 7, 8].includes(x.page) && (
        <label>
          {x.page === 3 ? "Event date" : "Due or target date"}
          <Input
            type="date"
            required={x.page === 3}
            value={x.date || ""}
            onChange={(e) =>
              set({ ...x, date: e.target.value || undefined, day: 0 })
            }
          />
        </label>
      )}
      {[2, 3].includes(x.page) && (
        <>
          <label>
            Start time
            <Input
              placeholder="10:00 AM"
              value={x.time}
              onChange={(e) => set({ ...x, time: e.target.value })}
            />
          </label>
          <label>
            Workspace
            <select
              value={x.space}
              onChange={(e) => set({ ...x, space: +e.target.value })}
            >
              {names.slice(4, 9).map((name, i) => (
                <option key={name} value={i + 4}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {x.page === 2 && (
        <label>
          Status
          <select
            value={x.status}
            onChange={(e) => set({ ...x, status: +e.target.value })}
          >
            {statuses.map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
      {[4, 7].includes(x.page) && (
        <label>
          Progress · {x.progress}%
          <input
            type="range"
            value={x.progress}
            onChange={(e) => set({ ...x, progress: +e.target.value })}
          />
        </label>
      )}
      <Fields x={x} set={set} />
      {!x.file && (
        <label>
          Attachment · up to 50 MB
          <Input
            type="file"
            accept="audio/*,application/pdf,image/png,image/jpeg"
            onChange={(e) => F(e.target.files?.[0])}
          />
        </label>
      )}
      <button className="primary" disabled={busy || !x.title.trim()}>
        {busy ? "Saving…" : x.source && x.id < 0 ? "Approve task" : "Save"}
      </button>
      {x.id >= 0 && (
        <>
          <button
            type="button"
            onClick={async () => {
              if (await save({ ...initial, archived: !initial.archived }))
                close();
            }}
          >
            {initial.archived ? "Restore" : "Archive"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm("Delete this entry and its attachment?"))
                void remove(initial);
            }}
          >
            Delete
          </button>
        </>
      )}
      {x.page === 2 && x.id >= 0 && (
        <button type="button" onClick={() => set({ ...x, date: today })}>
          Schedule today
        </button>
      )}
    </form>
  );
}
export function Settings({ onboarding = false }: { onboarding?: boolean }) {
  const { profile, uid, items, save, services } = useWork(),
    [x, set] = useState(profile),
    [msg, M] = useState("");
  const demo = uid === "demo",
    account = identity()?.user,
    client = useQueryClient();
  const [image, I] = useState("");
  useEffect(() => {
    let url = "";
    if (x.file)
      fileUrl(uid, x.file)
        .then((v) => {
          url = v;
          I(v);
        })
        .catch(() => M("Avatar unavailable"));
    return () => URL.revokeObjectURL(url);
  }, [uid, x.file]);
  const [leaving, setLeaving] = useState(false);
  async function logout() {
    if (leaving) return;
    setLeaving(true);
    try {
      await signOut(uid);
    } catch {
      setLeaving(false);
      M("Sign out failed. Check your connection and retry.");
    }
  }
  return (
    <article>
      <h1>{onboarding ? "Make Clarity yours" : "Your workspace"}</h1>
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save(x)) M("Preferences saved.");
        }}
      >
        <label>
          Display name
          <Input
            required
            maxLength={60}
            value={x.title}
            onChange={(e) => set({ ...x, title: e.target.value })}
          />
        </label>
        {!demo && <p>{account?.email}</p>}
        {(image || account?.picture) && (
          <img
            className="rounded-full object-cover size-16"
            alt="Profile"
            referrerPolicy="no-referrer"
            src={image || account?.picture}
          />
        )}
        {!x.file && (
          <label>
            Profile image
            <Input
              type="file"
              accept="image/png,image/jpeg"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (
                  !["image/png", "image/jpeg"].includes(f.type) ||
                  f.size > 2000000
                )
                  return M("Use a PNG or JPEG up to 2 MB.");
                try {
                  const file = await upload(uid, f);
                  set((v) => ({ ...v, file }));
                } catch (err) {
                  M((err as Error).message);
                }
              }}
            />
          </label>
        )}
        <Fields x={x} set={set} />
        {!onboarding && (
          <details>
            <summary>Dashboard visibility</summary>
            {[
              "Today’s focus",
              "Upcoming deadlines",
              "Active projects",
              "Daily agenda",
              "Learning journey",
              "Recent knowledge",
            ].map((n) => (
              <label key={n} className="row">
                <input
                  type="checkbox"
                  checked={x.fields?.["Hide " + n] !== "Yes"}
                  onChange={(e) =>
                    set({
                      ...x,
                      fields: {
                        ...x.fields,
                        ["Hide " + n]: e.target.checked ? "No" : "Yes",
                      },
                    })
                  }
                />
                {n}
              </label>
            ))}
          </details>
        )}
        <button className="primary" disabled={!x.title.trim()}>
          {onboarding ? "Create private workspace" : "Save preferences"}
        </button>
      </form>
      <p role="status">{msg}</p>
      {!onboarding && (
        <>
          <p className="my-4">
            {demo ? "Local demo · Browser storage" : "Private workspace"} ·{" "}
            {items.filter((v) => v.file).length} attachments · AI{" "}
            {services.ai ? "configured" : "off"} · Processing{" "}
            {services.processing ? "configured" : "off"} · Google Calendar
            disconnected
          </p>
          <button
            onClick={() =>
              demo
                ? download(JSON.stringify(items, null, 2), "clarity.json")
                : api(uid, "/export")
                    .then((data) =>
                      download(JSON.stringify(data, null, 2), "clarity.json"),
                    )
                    .catch(() => M("Export failed"))
            }
          >
            Export records (JSON, excludes files)
          </button>
        </>
      )}
      {demo && googleId && (
        <button onClick={() => location.replace("/")}>
          Return to Google sign-in
        </button>
      )}
      {!demo && (
        <>
          {!onboarding && <NotionSettingsCard />}
          {!onboarding && <ImportDemo />}
          <button disabled={leaving} onClick={logout}>
            {leaving ? "Signing out…" : "Sign out"}
          </button>
          <button disabled={leaving} onClick={logout}>
            Switch Google account
          </button>
          {!onboarding && (
            <button
              onClick={async () => {
                if (
                  prompt(
                    "Permanently delete your account and files? Type DELETE",
                  ) === "DELETE"
                ) {
                  try {
                    await api(uid, "/account", "DELETE");
                    await delMany(
                      (await keys<string>()).filter((k) =>
                        String(k).startsWith("audio:" + uid + ":"),
                      ),
                    );
                    await del("draft:" + uid);
                    client.clear();
                    leave();
                  } catch {
                    M(
                      "Deletion incomplete. Verify API configuration and retry.",
                    );
                  }
                }
              }}
            >
              Delete account
            </button>
          )}
        </>
      )}
    </article>
  );
}
