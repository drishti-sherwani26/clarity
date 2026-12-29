import { useState, useEffect, useRef } from "react";
import {
  QueryClientProvider,
  QueryClient,
  useQuery,
} from "@tanstack/react-query";
import {
  api,
  googleId,
  restore,
  apiUrl,
  signIn,
  signOut,
  type Identity,
} from "./lib/work";
import Shell from "./layouts/Shell";
import type { Item } from "./lib/data";
import Landscape from "./components/Landscape";
const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});
window.addEventListener("clarity-reset", () => client.clear());
type GIS = {
  initialize: (config: {
    client_id: string;
    nonce: string;
    callback: (r: { credential: string }) => void;
    auto_select: boolean;
  }) => void;
  renderButton: (
    el: HTMLElement,
    opts: Record<string, string | number>,
  ) => void;
  disableAutoSelect: () => void;
};
function gis() {
  return (window as Window & { google?: { accounts: { id: GIS } } }).google
    ?.accounts.id;
}
export default function Gate() {
  return (
    <QueryClientProvider client={client}>
      <GateContent />
    </QueryClientProvider>
  );
}
function GateContent() {
  const [demo, D] = useState(!googleId),
    [session, S] = useState<Identity>(),
    [error, E] = useState("");
  useEffect(() => {
    if (demo) return;
    let live = true;
    restore()
      .then((s) => {
        if (live) S(s);
      })
      .catch((e) => {
        if (live)
          E(
            e instanceof TypeError || e.name === "TimeoutError"
              ? "Cannot reach the account service. Check your connection and retry."
              : e.message,
          );
      });
    return () => {
      live = false;
    };
  }, [demo]);
  if (demo) return <Shell uid="demo" services={{}} />;
  if (!session?.user)
    return (
      <Login
        session={session}
        error={error}
        demo={() => D(true)}
        done={async () => {
          client.clear();
          const next = await restore();
          if (!next.user)
            throw Error(
              "Could not restore your session. Check your cookie settings.",
            );
          window.history.replaceState(null, "", location.pathname);
          S(next);
        }}
      />
    );
  return <Load key={session.user.id} user={session.user} />;
}
function Login({
  session,
  error,
  demo,
  done,
}: {
  session?: Identity;
  error: string;
  demo: () => void;
  done: () => Promise<void>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [busy, B] = useState(false),
    [message, M] = useState("");
  useEffect(() => {
    if (!session?.nonce) return;
    const nonce = session.nonce;
    let submitting = false;
    const timer = window.setTimeout(
      () =>
        M(
          "Google sign-in is taking too long. Check your connection and retry.",
        ),
      15000,
    );
    function ready() {
      clearTimeout(timer);
      if (!box.current) return;
      M("");
      const id = gis();
      if (!id) return M("Google Identity Services could not load.");
      id.initialize({
        nonce,
        auto_select: false,
        client_id: googleId,
        callback: async (r) => {
          if (submitting || !box.current) return;
          submitting = true;
          M("");
          B(true);
          try {
            await signIn(r.credential, session!.csrf);
            await done();
          } catch (e) {
            M(
              e instanceof TypeError || (e as Error).name === "TimeoutError"
                ? "Sign-in was interrupted. Refresh to check your session."
                : (e as Error).message,
            );
          } finally {
            submitting = false;
            B(false);
          }
        },
      });
      id.renderButton(box.current, {
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "pill",
        width: Math.min(320, box.current.clientWidth),
      });
    }
    if (gis()) {
      ready();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = ready;
    script.onerror = () => {
      clearTimeout(timer);
      M("Google sign-in could not load. Check your connection.");
    };
    document.head.appendChild(script);
    return () => {
      clearTimeout(timer);
      script.remove();
    };
  }, [session, done]);
  return (
    <div className="auth">
      <article className="welcome">
        <div className="hero">
          <Landscape />
          <div className="relative">
            <div className="brand">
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
              Clarity
            </div>
            <p>Less noise. More direction.</p>
          </div>
        </div>
        <h2>Welcome to your workspace</h2>
        <p>
          Sign in to keep your plans, projects and notes together across
          devices.
        </p>
        <div hidden={busy} ref={box} />
        <p role="status">
          {error ||
            message ||
            (busy
              ? "Opening your workspace…"
              : !session
                ? "Checking your session…"
                : new URLSearchParams(location.search).has("session")
                  ? "Your session ended. Sign in again."
                  : "")}
        </p>
        {(error || message) && (
          <button onClick={() => location.reload()}>Retry</button>
        )}
        <button disabled={busy || (!session && !error)} onClick={demo}>
          Explore local demo
        </button>
      </article>
    </div>
  );
}
function Load({ user }: { user: NonNullable<Identity["user"]> }) {
  const uid = user.id;
  const [exit, setExit] = useState("");
  const q = useQuery({
    queryKey: ["entries", uid],
    queryFn: async () => {
      const all: Item[] = [];
      for (;;) {
        const page = await api<Item[]>(uid, "/entries?offset=" + all.length);
        all.push(...page);
        if (page.length < 200) return all;
      }
    },
    staleTime: Infinity,
  });
  const health = useQuery({
    queryKey: ["health", uid],
    queryFn: async () => (await fetch(apiUrl + "/health")).json(),
  });
  if (q.isError)
    return (
      <article>
        Workspace unavailable.<p role="status">{exit}</p>
        <button onClick={() => q.refetch()}>Retry</button>
        <button
          onClick={async () => {
            setExit("Signing out…");
            try {
              await signOut(uid);
            } catch {
              setExit("Sign out failed. Please retry.");
            }
          }}
        >
          Sign out
        </button>
      </article>
    );
  if (!q.data) return <p role="status">Opening your private workspace…</p>;
  return (
    <Shell
      uid={uid}
      initial={q.data}
      display={user.name}
      services={health.data || {}}
    />
  );
}
