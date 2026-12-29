import { useNavigate } from "react-router-dom";
import VoiceReview, { type ReviewData } from "./VoiceReview";
import { useEffect, useState, useRef } from "react";
import { get, set, keys, delMany, getMany } from "idb-keyval";
import { Mic, Bookmark } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { download, api, useWork, upload, fileUrl, fresh } from "../lib/work";
import { type Item, item, paths } from "../lib/data";
import { Input } from "../components/ui/input";
import { SendToNotionButton } from "../components/Notion";
import type { Analysis } from "../../server/src/providers";
import { Preview } from "./Assistant";
const stamp = (s: number) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
export default function Studio() {
  const go = useNavigate(),
    auto = useRef(false),
    captured = useRef(""),
    { uid, save, services } = useWork(),
    prefix = "audio:" + uid + ":";
  const [state, S] = useState("Ready"),
    [title, T] = useState("Untitled session"),
    [category, C] = useState("Lecture"),
    [sec, tick] = useState(0),
    [marks, M] = useState<number[]>([]),
    [drafts, D] = useState<string[]>([]),
    [error, E] = useState(""),
    [blob, B] = useState<Blob>();
  const [percent, P] = useState(0);
  const rec = useRef<MediaRecorder | null>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    key = useRef(""),
    active = ["Recording", "Paused"].includes(state);
  useEffect(() => {
    keys<string>().then((list) =>
      D(
        list.filter((k) => String(k).startsWith(prefix) && k.endsWith(":meta")),
      ),
    );
    return () => {
      const r = rec.current;
      if (r && r.state !== "inactive") r.stop();
      r?.stream.getTracks().forEach((t) => t.stop());
    };
  }, [prefix]);
  useEffect(() => {
    if (state === "Recording") {
      const id = setInterval(() => tick((s) => s + 1), 1000);
      return () => clearInterval(id);
    }
  }, [state]);
  async function clear(k: string) {
    await delMany(
      (await keys<string>()).filter((v) => String(v).startsWith(k + ":")),
    );
    D((list) => list.filter((v) => v !== k + ":meta"));
  }
  async function recover(k: string, send = false) {
    try {
      key.current = k;
      const metadata = await get<{
        title: string;
        category: string;
        marks: number[];
        captured?: string;
      }>(k + ":meta");
      const list = (await keys<string>())
        .filter((v) => String(v).startsWith(k + ":chunk"))
        .sort();
      const parts = await getMany<Blob>(list);
      if (!parts.length || !metadata)
        throw Error("No recoverable audio. Discard or retry.");
      T(metadata.title);
      C(metadata.category);
      M(metadata.marks);

      captured.current = metadata.captured ?? "";
      const audio = new Blob(
        parts.filter((v): v is Blob => !!v),
        { type: parts[0]?.type.split(";")[0] },
      );
      B(audio);
      S("Review");
      if (send) await store(audio, metadata.marks);
    } catch (err) {
      E((err as Error).message);
      S("Ready");
    }
  }
  async function start() {
    let stream: MediaStream | undefined;
    S("Connecting");
    E("");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!canvas.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream),
        ctx = new AudioContext(),
        meter = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(meter);
      const samples = new Uint8Array(256);
      const k = prefix + crypto.randomUUID();
      key.current = k;
      auto.current = false;
      captured.current = new Date().toISOString();
      await set(k + ":meta", {
        title,
        category,
        marks: [],
        captured: captured.current,
      });
      if (!canvas.current) {
        stream.getTracks().forEach((t) => t.stop());
        await ctx.close();
        return;
      }
      let n = 0;
      const pending: Promise<void>[] = [];
      rec.current = r;
      r.ondataavailable = (e) => {
        if (!e.data.size) return;
        pending.push(
          set(k + ":chunk" + String(n++).padStart(8, "0"), e.data).catch(() => {
            E("Local storage full. Some audio could be missing.");
            if (r.state !== "inactive") r.stop();
          }),
        );
      };
      r.onstop = async () => {
        r.stream.getTracks().forEach((t) => t.stop());
        await ctx.close();
        await Promise.all(pending);
        if (canvas.current) await recover(k, auto.current);
      };
      r.onerror = () => E("Recording interrupted. Review available audio.");
      function draw() {
        const c = canvas.current,
          g = c?.getContext("2d");
        if (!g || !c || r.state === "inactive") return;
        meter.getByteTimeDomainData(samples);
        g.clearRect(0, 0, c.width, c.height);
        g.strokeStyle = "#a99abb";
        g.lineWidth = 2;
        g.beginPath();
        samples.forEach((v, i) =>
          g.lineTo((i * c.width) / 256, (v * c.height) / 256),
        );
        g.stroke();
        requestAnimationFrame(draw);
      }
      r.start(2000);
      tick(0);
      M([]);
      S("Recording");
      draw();
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      E("Check microphone access, HTTPS and browser recording support.");
      S("Ready");
    }
  }
  async function store(audio: Blob, bookmarks = marks) {
    S("Uploading");
    E("");
    try {
      P(0);
      const file = await upload(uid, audio, P);
      const session = fresh(9, title.trim() || "Untitled session");
      if (
        !(await save({
          ...session,
          file,
          fields: {
            Category: category,
            Bookmarks: bookmarks.join(","),
            Captured: captured.current,
          },
        }))
      )
        throw Error("Could not save recording");
      if (key.current)
        await clear(key.current).catch(() =>
          E("Recording saved. Local copy could not be cleared."),
        );
      key.current = "";
      B(undefined);
      M([]);
      tick(0);
      S("Saved");
      if (services.processing) {
        try {
          await api(uid, "/jobs/" + session.id, "POST");
          go(paths[9] + "/" + session.id);
        } catch {
          S("Ready");
          E(
            "Audio saved in session history. Open the session to retry processing.",
          );
        }
      } else S("Ready");
    } catch (err) {
      E((err as Error).message);
      S("Review");
    }
  }
  return (
    <article className="grid gap-4 recorder">
      <p>
        Get consent before recording. Keep this page open and your screen
        unlocked. Background recording is unreliable. Temporary chunks stay in
        this browser until saved or discarded.
      </p>
      <p>
        {services.processing
          ? "Stop saves your audio and sends it to " +
            (services.speechProvider === "openai"
              ? "Whisper for transcription and Gemini for review"
              : "Gemini for transcription and review") +
            ". Only approved suggestions enter your workspace."
          : "Manual save · Check Gemini settings and restart the API to enable review."}
      </p>
      <Input
        aria-label="Session title"
        disabled={state !== "Ready" && state !== "Review"}
        value={title}
        onChange={(e) => T(e.target.value)}
      />
      <select
        disabled={state !== "Ready" && state !== "Review"}
        aria-label="Session category"
        value={category}
        onChange={(e) => C(e.target.value)}
      >
        {[
          "Lecture",
          "Seminar",
          "Workshop",
          "Meeting",
          "Conference",
          "Brainstorming",
          "Voice note",
        ].map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
      <h2 className={active ? "live" : ""} role="status">
        {state} {state === "Uploading" ? percent + "%" : ""} · {stamp(sec)}
      </h2>
      <canvas
        width={720}
        height={72}
        className="w-full"
        hidden={!active}
        ref={canvas}
      />
      <p role="alert">{error}</p>
      <div className="toolbar">
        {active ? (
          <>
            <button
              onClick={() => {
                if (state === "Recording") {
                  rec.current?.pause();
                  S("Paused");
                } else {
                  rec.current?.resume();
                  S("Recording");
                }
              }}
            >
              {state === "Recording" ? "Pause" : "Resume"}
            </button>
            <button
              onClick={() => {
                const list = [...marks, sec];
                M(list);
                set(key.current + ":meta", {
                  title,
                  category,
                  marks: list,
                  captured: captured.current,
                }).catch(() => E("Bookmark was not saved"));
              }}
            >
              <Bookmark />
              Bookmark ({marks.length})
            </button>
            <button
              className="primary"
              onClick={() => {
                auto.current = !!services.processing;
                S("Finalizing");
                rec.current?.stop();
              }}
            >
              Stop
            </button>
          </>
        ) : state === "Ready" ? (
          <>
            <button className="primary" onClick={start}>
              <Mic />
              Start recording
            </button>
            <Input
              type="file"
              aria-label="Upload audio"
              accept="audio/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  key.current = "";
                  captured.current = "";
                  B(f);
                  T(f.name);
                  S("Review");
                }
              }}
            />
            {drafts.map((k) => (
              <div key={k}>
                <button onClick={() => recover(k.slice(0, -5))}>
                  Recover interrupted recording
                </button>
                <button
                  onClick={() => {
                    if (confirm("Discard local audio?"))
                      void clear(k.slice(0, -5));
                  }}
                >
                  Discard
                </button>
              </div>
            ))}
          </>
        ) : blob && state === "Review" ? (
          <>
            <Playback blob={blob} />
            <button
              disabled={!title.trim()}
              className="primary"
              onClick={() => blob && store(blob)}
            >
              {services.processing ? "Save and process" : "Save recording"}
            </button>
            <button
              onClick={async () => {
                if (confirm("Discard this audio?")) {
                  if (key.current) await clear(key.current);
                  key.current = "";
                  B(undefined);
                  S("Ready");
                  M([]);
                  tick(0);
                }
              }}
            >
              Discard
            </button>
          </>
        ) : null}
      </div>
      <p>
        50 MB per file · Audio above{" "}
        {services.speechProvider === "openai" ? 24 : 14} MB requires FFmpeg on
        the worker.
      </p>
    </article>
  );
}
function Playback({ blob }: { blob: Blob }) {
  const [url, U] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    U(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return (
    <div>
      <audio controls src={url || undefined} />
      <a href={url} download="session">
        Download audio
      </a>
    </div>
  );
}
type Job = {
  failure?: string;
  run: string;
  progress?: number;
  entry_id: number;
  state: string;
  result?: ReviewData & {
    notes?: Analysis;
    segments: { start: number; text: string }[];
  };
};
export function Session({ x }: { x: Item }) {
  const { uid, services, editor, items } = useWork(),
    [tab, Tab] = useState("Notes"),
    [submitting, submit] = useState(false),
    [url, U] = useState(""),
    [err, E] = useState(""),
    [q, Q] = useState(""),
    audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    let path = "";
    if (x.file)
      fileUrl(uid, x.file)
        .then((v) => {
          path = v;
          U(v);
        })
        .catch(() => E("Unable to open recording"));
    return () => URL.revokeObjectURL(path);
  }, [uid, x.file]);
  const jobs = useQuery({
    queryKey: ["jobs", uid],
    queryFn: () => api<Job[]>(uid, "/jobs"),
    enabled: uid !== "demo",
    refetchOnMount: "always",
    refetchInterval: (q) =>
      q.state.data?.some((j) =>
        ["Queued", "Transcribing", "Generating notes"].includes(j.state),
      )
        ? 4000
        : false,
  });
  const job = jobs.data?.find((v) => v.entry_id === x.id),
    a = job?.result?.notes,
    segments = job?.result?.segments;
  function seek(n: number) {
    if (audio.current) {
      Tab("Recording");
      audio.current.currentTime = n;
      void audio.current.play();
    }
  }
  const busy = ["Queued", "Transcribing", "Generating notes"].includes(
    job?.state || "",
  );
  const reviewed = items.find(
    (v) => v.page === 10 && v.fields?.Recording === String(x.id),
  );
  return (
    <>
      <p role="status">
        {err ||
          (jobs.isError
            ? "Unable to load processing status."
            : jobs.isLoading
              ? "Loading session…"
              : job
                ? (
                    {
                      Queued: job.failure
                        ? "Retry queued · " + job.failure
                        : "Queued · Waiting for worker",
                      Transcribing: "Transcribing",
                      "Generating notes": "Understanding",
                      Ready: "Ready for review",
                      Failed:
                        "Processing failed. Audio is saved. " +
                        (job.failure || "Retry processing."),
                      Cancelled: "Processing cancelled.",
                    } as Record<string, string>
                  )[job.state] + (busy ? " · " + job.progress + "%" : "")
                : services.processing
                  ? "Ready to submit"
                  : "Processing unavailable. Check Gemini settings and restart the API.")}
      </p>
      {busy && <progress className="w-full" max={100} value={job?.progress} />}
      <div className="mobileTabs">
        {["Notes", "Highlights", "Transcript", "Recording"].map((t) => (
          <button
            className={tab === t ? "primary" : ""}
            onClick={() => Tab(t)}
            key={t}
          >
            {t}
          </button>
        ))}
      </div>
      <div className={tab === "Recording" ? "" : "mobileHidden"}>
        <audio controls src={url || undefined} ref={audio} />
      </div>
      <div className="toolbar">
        {!x.fields?.Bookmarks && <p>No bookmarks yet.</p>}
        {x.fields?.Bookmarks?.split(",").map(
          (s, i) =>
            s && (
              <button key={i} onClick={() => seek(+s)}>
                <Bookmark />
                {stamp(+s)}
              </button>
            ),
        )}
        {services.processing && (
          <button
            disabled={submitting}
            onClick={async () => {
              try {
                submit(true);
                E("");
                await api(uid, "/jobs/" + x.id, busy ? "DELETE" : "POST");
                await jobs.refetch();
              } catch (e) {
                E((e as Error).message);
              } finally {
                submit(false);
              }
            }}
          >
            {busy
              ? "Cancel"
              : job
                ? job.state === "Ready"
                  ? "Reprocess recording"
                  : "Retry processing"
                : "Send to transcription and AI"}
          </button>
        )}
      </div>
      {job?.state === "Ready" && job.result && (
        <VoiceReview
          key={job.run}
          run={job.run}
          id={x.id}
          result={job.result}
          refresh={jobs.refetch}
        />
      )}
      {a && (
        <div className={tab === "Highlights" ? "" : "mobileHidden"}>
          {a.highlights?.map((h, i) => (
            <blockquote key={i}>{h}</blockquote>
          ))}
        </div>
      )}
      {segments && (
        <div className="split">
          <div className={tab === "Notes" ? "" : "mobileHidden"}>
            {a && (
              <>
                {" "}
                <Preview a={a} source={"session" + x.id} />
                <button
                  onClick={() =>
                    download(
                      "# " +
                        x.title +
                        "\n\n" +
                        a.summary +
                        "\n\n## Suggestions\n" +
                        a.recommendations.join("\n") +
                        "\n\n## Transcript\n" +
                        segments
                          ?.map((s) => stamp(s.start) + " " + s.text)
                          .join("\n"),
                      "session.md",
                    )
                  }
                >
                  Export notes and transcript
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    editor(
                      reviewed ?? {
                        ...item(
                          10,
                          x.title,
                          x.space,
                          a.summary +
                            "\n\n## Suggestions\n" +
                            a.recommendations.join("\n"),
                        ),
                        fields: {
                          Recording: String(x.id),
                          Collection: "Session notes",
                          Tags: a.tags.join(", "),
                        },
                      },
                    )
                  }
                >
                  {reviewed ? "Edit saved notes" : "Review and save to Vault"}
                </button>
                <SendToNotionButton
                  entryId={x.id}
                  isRecording
                  hasTranscript={!!segments?.length}
                />
              </>
            )}
          </div>
          <div className={tab === "Transcript" ? "" : "mobileHidden"}>
            <Input
              placeholder="Search transcript"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            {segments
              ?.filter((s) => s.text.toLowerCase().includes(q.toLowerCase()))
              .map((s, i) => (
                <button className="entry" key={i} onClick={() => seek(s.start)}>
                  {stamp(s.start)} · {s.text}
                </button>
              ))}
          </div>
        </div>
      )}
    </>
  );
}
