import { createContext, useContext } from "react";
import { create } from "zustand";
import { get, set, del } from "idb-keyval";
import { item, type Item } from "./data";
const env = import.meta.env;
export const googleId = env.VITE_GOOGLE_CLIENT_ID?.trim();
export const apiUrl = (env.VITE_API_URL || "http://localhost:5000").replace(
  /\/$/,
  "",
);
export type Identity = {
  user?: { id: string; name: string; email: string; picture?: string };
  csrf: string;
  nonce?: string;
};
let current: Identity | undefined;
export function identity() {
  return current;
}
export function headers(uid: string) {
  if (!current || uid !== current.user?.id)
    throw Error("Session changed. Sign in again.");
  return { "X-CSRF-Token": current.csrf };
}
export async function restore() {
  const r = await fetch(apiUrl + "/auth/session", {
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok)
    throw Error(
      "Account service is unavailable. Check the server configuration.",
    );
  current = (await r.json()) as Identity;
  return current;
}
const channel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("clarity-session")
    : undefined;
if (channel)
  channel.onmessage = () => {
    if (googleId && current) {
      conceal();
      location.reload();
    }
  };

function conceal() {
  current = undefined;
  document.getElementById("root")?.setAttribute("hidden", "");
  useNotice.getState().show("");
  window.dispatchEvent(new Event("clarity-reset"));
}
if (googleId) {
  window.addEventListener("pagehide", () => {
    if (current?.user) conceal();
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
}
export function checkSession(status: number) {
  if (status === 401 || status === 403) {
    conceal();
    location.replace("/?session=expired");
  }
}
export function leave() {
  conceal();
  channel?.postMessage("refresh");
  location.replace("/");
}
export async function signOut(uid: string) {
  await api(uid, "/auth/logout", "POST");
  try {
    const g = (
      window as Window & {
        google?: { accounts?: { id?: { disableAutoSelect?: () => void } } };
      }
    ).google;
    g?.accounts?.id?.disableAutoSelect?.();
  } finally {
    conceal();
    channel?.postMessage("refresh");
    try {
      await Promise.race([
        del("draft:" + uid),
        new Promise((resolve) => setTimeout(resolve, 1000)),
      ]);
    } finally {
      location.replace("/");
    }
  }
}
export async function signIn(credential: string, csrf: string) {
  const r = await fetch(apiUrl + "/auth/google", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: JSON.stringify({ credential }),
    signal: AbortSignal.timeout(30000),
  });
  if (r.status === 403) {
    const body = await r.json().catch(() => null);
    if (body?.error === "missing_session")
      throw Error("Your sign-in session is missing. Check whether your browser blocked cookies for Clarity, then refresh and try again.");
  }
  if (!r.ok) throw Error("Google sign-in failed. Refresh and try again.");
  channel?.postMessage("refresh");
}
export const useNotice = create<{
  message: string;
  show: (message: string) => void;
}>((set) => ({ message: "", show: (message) => set({ message }) }));
export async function api<T = void>(
  uid: string,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(apiUrl + path, {
    method,
    signal: path === "/auth/logout" ? AbortSignal.timeout(15000) : undefined,
    credentials: "include",
    headers: {
      ...headers(uid),
      ...(body instanceof FormData
        ? {}
        : {
            "Content-Type":
              body instanceof Blob
                ? "application/octet-stream"
                : "application/json",
          }),
      ...(path === "/account" ? { "X-Confirm": "DELETE" } : {}),
    },
    body:
      body instanceof Blob || body instanceof FormData
        ? body
        : JSON.stringify(body),
  });
  checkSession(response.status);
  if (!response.ok && path.startsWith("/academics/")) {
    const details = await response.json().catch(() => null);
    if (
      typeof details?.error === "string" &&
      details.error !== "Request failed"
    )
      throw Error(details.error);
    if (response.status === 413)
      throw Error("Choose a smaller file or paste a shorter syllabus.");
    if (response.status === 415) throw Error("Choose a PDF, PNG or JPEG.");
  }
  if (!response.ok)
    throw Error(
      response.status === 503
        ? "Service unavailable. Check provider configuration."
        : response.status === 429
          ? "Usage limit reached. Try later."
          : "Request failed (" + response.status + "). Please retry.",
    );
  return response.headers.get("content-type")?.includes("json")
    ? response.json()
    : (undefined as T);
}
export async function upload(
  uid: string,
  file: Blob,
  onProgress?: (n: number) => void,
) {
  if (file.size > 52428800 || !file.size)
    throw Error("Choose a non-empty file up to 50 MB.");
  if (uid === "demo") {
    const key = crypto.randomUUID();
    await set("demo:" + key, file);
    return key;
  }
  if (onProgress) {
    return new Promise<string>((resolve, reject) => {
      const req = new XMLHttpRequest();
      req.open("POST", apiUrl + "/files");
      req.withCredentials = true;
      req.setRequestHeader("X-CSRF-Token", headers(uid)["X-CSRF-Token"]);
      req.setRequestHeader("Content-Type", "application/octet-stream");
      req.upload.onprogress = (e) =>
        onProgress(Math.round((100 * e.loaded) / file.size));
      req.responseType = "json";
      req.onload = () => {
        checkSession(req.status);
        return req.status === 200 && req.response?.file
          ? resolve(req.response.file)
          : reject(Error("Upload failed. Check file and storage settings."));
      };
      req.onerror = () => reject(Error("Network error. Retry upload."));
      req.send(file);
    });
  }
  return (await api<{ file: string }>(uid, "/files", "POST", file)).file;
}
export async function fileUrl(uid: string, file: string) {
  if (uid === "demo") {
    const blob = await get<Blob>("demo:" + file);
    if (!blob) throw Error("Local file unavailable");
    return URL.createObjectURL(blob);
  }
  const r = await fetch(apiUrl + "/files/" + encodeURIComponent(file), {
    credentials: "include",
    headers: headers(uid),
  });
  checkSession(r.status);
  if (!r.ok) throw Error("Attachment unavailable");
  return URL.createObjectURL(await r.blob());
}
export const dropDemo = (file: string) => del("demo:" + file);
export function iso(zone?: string, d = new Date()) {
  return d.toLocaleDateString("sv-SE", { timeZone: zone });
}
export function offset(day: string, n: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function fresh(page: number, title = "") {
  return {
    ...item(page, title, page >= 4 && page <= 8 ? page : 4),
    id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
    user: true,
  };
}
export const statuses = [
  "Backlog",
  "To Do",
  "In Progress",
  "On Hold",
  "Completed",
];
export type Workspace = {
  uid: string;
  items: Item[];
  today: string;
  profile: Item;
  receiveEntry: (chat: Item) => void;
  save: (x: Item) => Promise<boolean>;
  remove: (x: Item) => Promise<void>;
  editor: (x: Item) => void;
  ask: (x?: Item) => void;
  services: {
    semantic?: boolean;
    ai?: boolean;
    processing?: boolean;
    speechProvider?: string;
    storage?: boolean;
  };
};
export const Context = createContext<Workspace | null>(null);
export function useWork() {
  return useContext(Context)!;
}
export function download(data: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "text/plain" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function dates(x: Item, today: string) {
  return [
    x.date ??
      (!x.user && [2, 3].includes(x.page) ? offset(today, x.day) : undefined),
    x.fields?.Scheduled,
    x.fields?.Expiration,
    x.fields?.["Follow up"],
  ].filter(Boolean) as string[];
}
export function minutes(x: Item) {
  const m = x.time.match(/^(\d{1,2}):(\d\d)\s*(am|pm)?$/i);
  return m
    ? 60 *
        (m[3]
          ? (Number(m[1]) % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0)
          : Number(m[1])) +
        Number(m[2])
    : 1440;
}
export function occurs(x: Item, date: string, today: string) {
  return dates(x, today).some(
    (d) =>
      d === date ||
      (d < date &&
        (x.fields?.Repeat === "Daily" ||
          (x.fields?.Repeat === "Weekly" &&
            (Date.parse(date) - Date.parse(d)) % 604800000 === 0) ||
          (x.fields?.Repeat === "Monthly" && d.slice(-2) === date.slice(-2)))),
  );
}
