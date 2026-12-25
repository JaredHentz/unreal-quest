import React, { useState } from "react";
import { UploadCloud, Plus, Trash2 } from "lucide-react";
import {
  classes,
  common,
  concept,
  directions,
  groups,
  sourceFields,
  stages,
  type Asset,
  type Term,
  type Fields,
} from "../shared/model.ts";
import { api, Button, Modal, termPath } from "./ui.tsx";
type Props = { terms: Term[]; close: () => void; refresh: () => void };
const labels: Fields = {
  view: "Viewing direction",
  origin: "Source / origin",
  url: "Source URL",
  sourceType: "Source type",
  captured: "Capture date",
  client: "Client / version",
  direction: "Art direction",
  settings: "Generation settings",
  inputs: "Input asset IDs (comma separated)",
  tags: "Tags (comma separated)",
};
const options: Record<string, string[]> = {
  direction: directions,
  stage: stages,
  authenticity: classes,
};
function field(k: string, value: string, change: (x: string) => void) {
  const props = {
    value,
    onChange: (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => change(e.target.value),
  };
  return (
    <label
      key={k}
      className={
        [
          "description",
          "notes",
          "prompt",
          "settings",
          "inputs",
          "tags",
        ].includes(k)
          ? "span"
          : ""
      }
    >
      {labels[k] || k}
      {options[k] ? (
        <select {...props}>
          {k === "direction" && <option value="">Unspecified</option>}
          {options[k].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      ) : ["description", "notes", "prompt", "settings"].includes(k) ? (
        <textarea {...props} />
      ) : (
        <input {...props} list={k === "tags" ? "tag-list" : undefined} />
      )}
    </label>
  );
}
const csv = (s: string) =>
  s
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
export function Editor({
  terms,
  a,
  kind,
  ids,
  files,
  close,
  refresh,
}: { a?: Asset; kind: string; ids?: string[]; files?: File[] } & Props) {
  const bulk = !!ids,
    importing = !!files;
  const [upload, setUpload] = useState(files || []);
  const [changes, set] = useState<Record<string, any>>({});
  const [error, warn] = useState(""),
    [busy, progress] = useState("");
  const values: Record<string, any> = {
    stage: stages[0],
    authenticity: classes[0],
    ...a?.meta,
    subjects: a?.subjects || [],
    collections: a?.collections || [],
    tags: a?.tags.join(", ") || "",
    inputs: a?.inputs.join(", ") || "",
    sources: a?.sources || [],
    ...changes,
  };
  const change = (k: string, x: any) => set((c) => ({ ...c, [k]: x }));
  const sources: Fields[] = values.sources;
  function setSource(i: number, key: string, val: string) {
    change(
      "sources",
      sources.map((s, j) => (i === j ? { ...s, [key]: val } : s)),
    );
  }
  async function save() {
    warn("");
    progress("Saving…");
    const body = { ...changes };
    if (bulk) {
      for (const g of groups) if (g in body) body[g + "Mode"] ??= "add";
      body.appendSources = true;
    }
    for (const k of ["inputs", "tags"]) if (k in body) body[k] = csv(body[k]);
    try {
      if (importing) {
        if (!upload.length) throw Error("Choose images first");
        if (!body.subjects?.length) throw Error("Select at least one subject");
        const failures: File[] = [],
          messages: string[] = [];
        let duplicates = 0;
        for (const [i, f] of upload.entries()) {
          progress("Importing " + (i + 1) + " / " + upload.length);
          const form = new FormData();
          form.append("metadata", JSON.stringify({ ...body, kind }));
          form.append("file", f);
          try {
            if ((await api("assets", form)).duplicate) duplicates++;
          } catch (e) {
            failures.push(f);
            messages.push(f.name + " · " + e);
          }
        }
        if (duplicates)
          alert(
            duplicates +
              " existing image(s) matched. Added new links and sources.",
          );
        if (failures.length) {
          setUpload(failures);
          refresh();
          throw Error(messages.join("\n"));
        }
      } else if (bulk)
        await api("assets/bulk", { ids, changes: body }, "PATCH");
      else await api("assets/" + a!.id, body, "PATCH");
      refresh();
      close();
    } catch (e) {
      warn(String(e));
    } finally {
      progress("");
    }
  }
  return (
    <Modal
      title={
        importing
          ? "Import " + (kind === "reference" ? "references" : "concept art")
          : bulk
            ? "Edit " + ids.length + " assets"
            : "Edit metadata"
      }
      close={() => {
        if (!busy) close();
      }}
    >
      <section>
        {a && <p>Asset ID · {a.id}</p>}
        {importing && (
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setUpload([...e.dataTransfer.files]);
            }}
          >
            <UploadCloud />
            {upload.length
              ? upload.length + " selected · " + upload[0].name
              : "Drop images here or browse files"}
            <small>PNG, JPEG, WebP, GIF, AVIF · 100 MB each</small>
            <input
              hidden
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => setUpload(Array.from(e.target.files || []))}
            />
          </label>
        )}
        {bulk && (
          <p>
            Only changed fields apply. Clearing a field removes its value.
            Sources added here will be appended.
          </p>
        )}
        <div className="grid2">
          {[
            ...common,
            ...(kind === "concept" ? [...concept, "inputs"] : ["authenticity"]),
          ].map((k) =>
            bulk && options[k] ? (
              <label key={k}>
                {k}
                <select
                  value={changes[k] ?? "-"}
                  onChange={(e) => {
                    const next = { ...changes };
                    if (e.target.value === "-") delete next[k];
                    else next[k] = e.target.value;
                    set(next);
                  }}
                >
                  <option value="-">Unchanged</option>
                  {options[k].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            ) : (
              field(k, values[k] || "", (v) => change(k, v))
            ),
          )}
        </div>
        {groups.map((g) => (
          <div key={g}>
            <h3>
              {g}
              {g === "subjects" ? " *" : ""}
              {bulk && (
                <select
                  value={values[g + "Mode"] || "add"}
                  onChange={(e) => {
                    change(g + "Mode", e.target.value);
                    if (e.target.value === "replace" && !(g in changes))
                      change(g, g === "tags" ? "" : []);
                  }}
                >
                  {["add", "remove", "replace"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              )}
            </h3>
            {g === "tags" ? (
              <>
                {field(g, values.tags, (v) => change(g, v))}
                <datalist id="tag-list">
                  {terms
                    .filter((t) => t.category === g)
                    .map((t) => (
                      <option key={t.id}>{t.name}</option>
                    ))}
                </datalist>
              </>
            ) : (
              <div className="choices">
                {terms
                  .filter((t) => t.category === g)
                  .map((t) => {
                    const id = String(t.id);
                    return (
                      <label key={id}>
                        <input
                          type="checkbox"
                          checked={values[g].includes(id)}
                          onChange={(e) =>
                            change(
                              g,
                              e.target.checked
                                ? [...values[g], id]
                                : values[g].filter((x: string) => x !== id),
                            )
                          }
                        />
                        {termPath(terms, t)}
                      </label>
                    );
                  })}
                {!terms.some((t) => t.category === g) && (
                  <small>Create a collection in Organize.</small>
                )}
              </div>
            )}
          </div>
        ))}
        <h3>
          Sources{" "}
          <Button onClick={() => change("sources", [...sources, {}])}>
            <Plus />
            Add source
          </Button>
        </h3>
        {sources.map((s, i) => (
          <div key={i} className="grid2 source">
            {sourceFields.map((k) =>
              field(k, s[k] || "", (v) => setSource(i, k, v)),
            )}
            <Button
              onClick={() =>
                change(
                  "sources",
                  sources.filter((_, j) => i !== j),
                )
              }
            >
              <Trash2 />
              Remove source
            </Button>
          </div>
        ))}
      </section>
      {error && <p className="error">{error}</p>}
      <footer>
        <Button onClick={close} disabled={!!busy}>
          Cancel
        </Button>
        <Button variant="primary" disabled={!!busy} onClick={save}>
          {busy || (importing ? "Import images" : "Save changes")}
        </Button>
      </footer>
    </Modal>
  );
}
export function Manage({ terms, refresh, close }: Props) {
  const [category, group] = useState<string>("subjects"),
    [id, select] = useState(0),
    [name, rename] = useState(""),
    [parent, move] = useState(0),
    [merge, target] = useState(0);
  function pick(t?: Term) {
    select(t?.id || 0);
    rename(t?.name || "");
    move(t?.parent || 0);
    target(0);
    describe(t?.description || "");
  }
  const [description, describe] = useState("");
  const list = terms.filter((t) => t.category === category);
  async function save(remove = false) {
    if (
      remove &&
      !confirm(
        merge
          ? "Merge tag links and remove the old tag?"
          : "Remove this entry and its links?",
      )
    )
      return;
    try {
      await api("terms", {
        id,
        category,
        name,
        description,
        parent: parent || null,
        remove,
        merge,
      });
      pick();
      refresh();
    } catch (e) {
      alert(e);
    }
  }
  return (
    <Modal title="Organize library" close={close}>
      <section>
        <div className="row">
          {groups.map((g) => (
            <Button
              key={g}
              variant={category === g ? "primary" : "default"}
              onClick={() => {
                group(g);
                pick();
              }}
            >
              {g}
            </Button>
          ))}
        </div>
        <h3>Choose an entry</h3>
        <select
          value={id}
          onChange={(e) => pick(list.find((t) => t.id === +e.target.value))}
        >
          <option value={0}>+ Create new</option>
          {list.map((t) => (
            <option key={t.id} value={t.id}>
              {termPath(terms, t)}
            </option>
          ))}
        </select>
        <h3>Name</h3>
        <input value={name} onChange={(e) => rename(e.target.value)} />
        <h3>Description</h3>
        <textarea
          value={description}
          onChange={(e) => describe(e.target.value)}
        />
        {(category === "subjects" || (category === "tags" && !!id)) && (
          <>
            <h3>
              {category === "subjects"
                ? "Parent subject"
                : "Merge into another tag"}
            </h3>
            <select
              value={parent || merge}
              onChange={(e) =>
                (category === "subjects" ? move : target)(+e.target.value)
              }
            >
              <option value={0}>None</option>
              {list
                .filter((t) => t.id !== id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {termPath(terms, t)}
                  </option>
                ))}
            </select>
          </>
        )}
      </section>
      <footer>
        {!!id && (
          <Button variant="danger" onClick={() => save(true)}>
            {merge ? "Merge" : "Delete"}
          </Button>
        )}
        <Button
          variant="primary"
          disabled={!name.trim() || !!merge}
          onClick={() => save()}
        >
          {id ? "Save changes" : "Create"}
        </Button>
      </footer>
    </Modal>
  );
}
