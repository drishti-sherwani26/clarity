import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Search,
  Send,
  Unlink,
} from "lucide-react";
import { apiUrl, checkSession, headers, useWork } from "../lib/work";
import { Input } from "./ui/input";

type NotionStatus = {
  configured: boolean;
  connected: boolean;
  reconnectRequired?: boolean;
  workspaceName?: string;
  updatedAt?: string;
};

type NotionPage = {
  id: string;
  title: string;
  url: string;
};

type NotionExportRecord = {
  destination: string;
  pageId?: string;
  url?: string;
  state: string;
  exportedAt?: string;
  transcript?: boolean;
};

async function notionFetch<T>(
  uid: string,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(apiUrl + path, {
    method,
    credentials: "include",
    headers: {
      ...headers(uid),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  checkSession(response.status);
  const isJson = response.headers.get("content-type")?.includes("json");
  const data = isJson ? await response.json() : undefined;
  if (!response.ok) {
    throw Error(
      typeof data?.error === "string" && data.error
        ? data.error
        : "Notion request failed (" + response.status + "). Please retry.",
    );
  }
  return data as T;
}

const callbackMessages: Record<string, { text: string; tone: "ok" | "error" }> =
  {
    connected: {
      text: "Notion connected successfully.",
      tone: "ok",
    },
    cancelled: {
      text: "Notion connection was cancelled.",
      tone: "error",
    },
    failed: {
      text: "Could not complete the Notion connection. Please try again.",
      tone: "error",
    },
    invalid: {
      text: "The Notion connection request expired or was invalid. Please try again.",
      tone: "error",
    },
  };

export function NotionSettingsCard() {
  const { uid } = useWork();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "error" }>();

  const status = useQuery({
    queryKey: ["notion-status", uid],
    queryFn: () => notionFetch<NotionStatus>(uid, "/notion/status"),
    enabled: uid !== "demo",
    refetchOnMount: "always",
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const result = params.get("notion");
    if (!result) return;
    const msg = callbackMessages[result];
    if (msg) setNotice(msg);
    params.delete("notion");
    const next =
      location.pathname + (params.toString() ? "?" + params.toString() : "");
    window.history.replaceState(null, "", next);
    void queryClient.invalidateQueries({ queryKey: ["notion-status", uid] });
  }, [location.pathname, location.search, queryClient, uid]);

  async function connect() {
    setBusy(true);
    setNotice(undefined);
    try {
      const { url } = await notionFetch<{ url: string }>(
        uid,
        "/notion/connect",
        "POST",
        { back: location.pathname },
      );
      window.location.assign(url);
    } catch (err) {
      setNotice({ text: (err as Error).message, tone: "error" });
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!confirm("Disconnect Notion from your Clarity account?")) return;
    setBusy(true);
    setNotice(undefined);
    try {
      await notionFetch(uid, "/notion/disconnect", "POST");
      await queryClient.invalidateQueries({ queryKey: ["notion-status", uid] });
      setNotice({ text: "Notion disconnected.", tone: "ok" });
    } catch (err) {
      setNotice({ text: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const data = status.data;
  const label = status.isLoading
    ? "Checking…"
    : status.isError
      ? "Unavailable"
      : !data?.configured
        ? "Not Configured"
        : data.connected
          ? "Connected"
          : data.reconnectRequired
            ? "Reconnect Required"
            : "Not Connected";

  return (
    <section
      aria-label="Integrations"
      className="my-6 grid gap-3 rounded-xl border p-5"
      style={{ background: "var(--paper)", borderColor: "var(--line)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="m-0 text-base font-semibold">Integrations</h2>
          <p className="m-0 text-sm" style={{ color: "var(--muted)" }}>
            Connect external workspaces to export your Clarity notes.
          </p>
        </div>
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
        style={{ background: "var(--bg)", borderColor: "var(--line)" }}
      >
        <div className="flex items-start gap-3">
          <FileText aria-hidden="true" className="mt-0.5 shrink-0" />
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm font-semibold">Notion</strong>
              <span
                role="status"
                className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                style={{
                  background: data?.connected ? "var(--lav)" : "var(--side)",
                  color: data?.connected ? "var(--purple)" : "var(--muted)",
                }}
              >
                {label}
              </span>
            </div>
            <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
              {status.isError
                ? (status.error as Error)?.message ||
                  "Unable to check Notion connection status. Make sure the API server is restarted and running."
                : !data?.configured && !status.isLoading
                  ? "Notion environment credentials are missing on the server."
                  : data?.connected
                    ? `Workspace: ${data.workspaceName || "Notion workspace"}. Send notes from Recording Studio and Knowledge Vault.`
                    : "Export generated recording notes and Knowledge Vault pages to a Notion page you choose."}
            </p>
          </div>
        </div>

        <div className="toolbar m-0">
          {data?.connected ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={connect}
              >
                Reconnect Notion
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={disconnect}
              >
                <Unlink aria-hidden="true" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={busy || status.isLoading || !data?.configured}
              onClick={connect}
            >
              {busy ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Send aria-hidden="true" />
              )}
              {busy ? "Redirecting…" : "Connect to Notion"}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className="m-0 text-sm"
          style={{
            color: notice.tone === "error" ? "var(--ink)" : "var(--purple)",
          }}
        >
          {notice.text}
        </p>
      )}
    </section>
  );
}

export function SendToNotionButton({
  entryId,
  isRecording = false,
  hasTranscript = false,
}: {
  entryId: number;
  isRecording?: boolean;
  hasTranscript?: boolean;
}) {
  const { uid } = useWork();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [includeTranscript, setIncludeTranscript] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [exported, setExported] = useState<{ url: string; title: string }>();

  const status = useQuery({
    queryKey: ["notion-status", uid],
    queryFn: () => notionFetch<NotionStatus>(uid, "/notion/status"),
    enabled: uid !== "demo" && open,
    refetchOnMount: "always",
  });

  const pages = useQuery({
    queryKey: ["notion-pages", uid, search.trim()],
    queryFn: () => {
      const qs = search.trim()
        ? "?q=" + encodeURIComponent(search.trim())
        : "";
      return notionFetch<{ pages: NotionPage[] }>(uid, "/notion/pages" + qs);
    },
    enabled: uid !== "demo" && open && !!status.data?.connected,
  });

  const previous = useQuery({
    queryKey: ["notion-exports", uid, entryId],
    queryFn: () =>
      notionFetch<{ exports: NotionExportRecord[] }>(
        uid,
        "/notion/exports/" + entryId,
      ),
    enabled: uid !== "demo" && open,
  });

  if (uid === "demo") return null;

  async function submit() {
    if (!selected) return;
    setExporting(true);
    setError("");
    setExported(undefined);
    try {
      const res = await notionFetch<{
        pageId: string;
        url: string;
        title: string;
      }>(uid, "/notion/export", "POST", {
        entryId,
        parentId: selected,
        includeTranscript: isRecording && hasTranscript && includeTranscript,
      });
      setExported({ url: res.url, title: res.title });
      await queryClient.invalidateQueries({
        queryKey: ["notion-exports", uid, entryId],
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setExporting(false);
    }
  }

  const pageList = pages.data?.pages ?? [];
  const lastExport = previous.data?.exports?.[0];

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setError("");
        }}
      >
        <Send aria-hidden="true" />
        Send to Notion
      </button>

      {open && (
        <section
          aria-label="Send to Notion"
          className="my-3 grid w-full basis-full gap-3 rounded-xl border p-4"
          style={{ background: "var(--paper)", borderColor: "var(--line)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm font-semibold">Send to Notion</strong>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>

          {status.isLoading ? (
            <p className="m-0 text-sm" role="status">
              Checking Notion connection…
            </p>
          ) : !status.data?.connected ? (
            <div className="grid gap-2">
              <p className="m-0 text-sm" style={{ color: "var(--muted)" }}>
                {status.data?.reconnectRequired
                  ? "Your Notion connection expired. Reconnect it in Settings."
                  : "Notion is not connected yet. Connect your workspace in Settings → Integrations."}
              </p>
              <Link to="/settings" className="w-fit">
                Open Settings
              </Link>
            </div>
          ) : (
            <>
              <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
                Connected to{" "}
                <strong>
                  {status.data.workspaceName || "Notion workspace"}
                </strong>
                . Choose a destination page shared with Clarity.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <Search aria-hidden="true" />
                <Input
                  aria-label="Search Notion pages"
                  placeholder="Search destination Notion pages…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {pages.isLoading ? (
                <p className="m-0 text-sm" role="status">
                  Loading Notion pages…
                </p>
              ) : pages.isError ? (
                <p className="m-0 text-sm" role="alert">
                  {(pages.error as Error).message}
                </p>
              ) : !pageList.length ? (
                <p className="m-0 text-sm" style={{ color: "var(--muted)" }}>
                  No accessible Notion pages found. Share at least one page with
                  your Clarity Notion connection and try again.
                </p>
              ) : (
                <label className="grid gap-1 text-sm">
                  Destination page
                  <select
                    aria-label="Destination Notion page"
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    <option value="">Select a Notion page…</option>
                    {pageList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {isRecording && hasTranscript && (
                <label className="row text-sm">
                  <input
                    type="checkbox"
                    checked={includeTranscript}
                    onChange={(e) => setIncludeTranscript(e.target.checked)}
                  />
                  Include timestamped transcript
                </label>
              )}

              <div className="toolbar m-0">
                <button
                  type="button"
                  className="primary"
                  disabled={!selected || exporting || pages.isLoading}
                  onClick={submit}
                >
                  {exporting ? (
                    <Loader2 aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Send aria-hidden="true" />
                  )}
                  {exporting ? "Sending…" : "Export page"}
                </button>
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="m-0 text-sm">
              {error}
            </p>
          )}

          {exported && (
            <div
              role="status"
              className="flex flex-wrap items-center gap-2 rounded-lg p-3 text-sm"
              style={{ background: "var(--lav)", color: "var(--ink)" }}
            >
              <CheckCircle2
                aria-hidden="true"
                style={{ color: "var(--purple)" }}
              />
              <span>Sent “{exported.title}” to Notion.</span>
              <a
                href={exported.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--purple)" }}
              >
                Open in Notion
                <ExternalLink aria-hidden="true" />
              </a>
            </div>
          )}

          {!exported && lastExport?.url && (
            <p
              className="m-0 flex flex-wrap items-center gap-2 text-xs"
              style={{ color: "var(--muted)" }}
            >
              <span>Previously exported:</span>
              <a
                href={lastExport.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open last Notion page
                <ExternalLink aria-hidden="true" />
              </a>
            </p>
          )}
        </section>
      )}
    </>
  );
}
