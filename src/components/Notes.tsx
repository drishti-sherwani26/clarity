import { useRef, useState, useEffect } from "react";
import { Bold, Italic, Heading, List, Quote } from "lucide-react";
import type { Item } from "../lib/data";
import { useWork } from "../lib/work";
export default function Notes({
  x,
  body,
  change,
}: {
  x: Item;
  body: string;
  change: (s: string) => void;
}) {
  const { save } = useWork(),
    area = useRef<HTMLTextAreaElement>(null),
    [status, S] = useState("");
  const write = useRef(save),
    pending = useRef(x.body),
    chain = useRef(Promise.resolve());
  useEffect(() => {
    write.current = save;
  }, [save]);
  useEffect(() => {
    if (body === x.body || pending.current === body) return;
    S("Saving…");
    let sent = false;
    function flush() {
      if (sent || pending.current === body) return;
      sent = true;
      pending.current = body;
      chain.current = chain.current.then(async () => {
        const ok = await write.current({ ...x, body });
        if (pending.current === body) S(ok ? "Saved" : "Save failed");
      });
    }
    const id = setTimeout(flush, 650);
    function leave() {
      flush();
    }
    window.addEventListener("pagehide", leave);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pagehide", leave);
    };
  }, [body, x]);
  function wrap(mark: string, pair = false) {
    const el = area.current!;
    const start = el.selectionStart,
      end = el.selectionEnd;
    change(
      body.slice(0, start) +
        mark +
        body.slice(start, end) +
        (pair ? mark : "") +
        body.slice(end),
    );
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + mark.length, end + mark.length);
    });
  }
  return (
    <div className="writing">
      <div className="toolbar">
        <button
          aria-label="Highlight in bold"
          title="Highlight in bold"
          onClick={() => wrap("**", true)}
        >
          <Bold />
        </button>
        <button aria-label="Italic" onClick={() => wrap("*", true)}>
          <Italic />
        </button>
        <button aria-label="Heading" onClick={() => wrap("## ")}>
          <Heading />
        </button>
        <button aria-label="Bullet" onClick={() => wrap("- ")}>
          <List />
        </button>
        <button aria-label="Quote" onClick={() => wrap("> ")}>
          <Quote />
        </button>
        <small role="status">{status}</small>
      </div>
      <textarea
        ref={area}
        aria-label="Markdown notes"
        rows={9}
        value={body}
        onChange={(e) => change(e.target.value)}
        onBlur={() => {
          if (body !== x.body && pending.current !== body) {
            pending.current = body;
            chain.current = chain.current.then(async () => {
              S(
                (await write.current({ ...x, body })) ? "Saved" : "Save failed",
              );
            });
          }
        }}
      />
    </div>
  );
}
