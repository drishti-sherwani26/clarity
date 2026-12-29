import { useState } from "react";
import { type Item, names, seed } from "../lib/data";
import { useWork, fresh, offset } from "../lib/work";
export default function ImportDemo() {
  const { save, today, items } = useWork();
  const [rows, R] = useState<Item[]>([]),
    [selected, S] = useState<number[]>([]),
    [busy, B] = useState(false),
    [message, M] = useState("");
  function review() {
    try {
      const data: Item[] =
        JSON.parse(localStorage.getItem("clarity.v1") || "null") || seed;
      R(
        data.filter(
          (x) =>
            x.page <= 10 &&
            x.page !== 9 &&
            !items.some((v) => v.source === "demo-" + x.id),
        ),
      );
      M(
        "Choose entries to copy. Files, recordings and links to other records stay local.",
      );
    } catch {
      M("Local entries could not be read.");
    }
  }
  async function copy() {
    B(true);
    let n = 0;
    for (const x of rows.filter((v) => selected.includes(v.id))) {
      const fields = { ...x.fields };
      for (const k of ["Related", "Dependency", "Project", "Note", "Recording"])
        delete fields[k];
      if (
        !(await save({
          ...x,
          fields,
          date:
            x.date ||
            (!x.user && [2, 3].includes(x.page)
              ? offset(today, x.day)
              : undefined),
          file: undefined,
          id: fresh(x.page).id,
          user: true,
          source: "demo-" + x.id,
        }))
      )
        break;
      n++;
      R((list) => list.filter((v) => v.id !== x.id));
    }
    M("Imported " + n + " entries.");
    S([]);
    B(false);
  }
  return (
    <details>
      <summary onClick={review}>Review local demo import</summary>
      <p>{message}</p>
      {rows.map((x) => (
        <label className="row" key={x.id}>
          <input
            type="checkbox"
            checked={selected.includes(x.id)}
            onChange={(e) =>
              S(
                e.target.checked
                  ? [...selected, x.id]
                  : selected.filter((i) => i !== x.id),
              )
            }
          />
          {names[x.page]} · {x.title}
        </label>
      ))}
      <button disabled={busy || !selected.length} onClick={copy}>
        Import selected ({selected.length})
      </button>
    </details>
  );
}
