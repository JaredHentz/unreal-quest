import React, { useState, useEffect, useRef } from "react";
import {
  Check,
  X,
  SkipForward,
  Undo2,
  ZoomIn,
  ZoomOut,
  Edit3,
  Trash2,
  ArrowLeft,
  RotateCcw,
} from "lucide-react";
import { api, Button, Modal, pref, grip, Score, Status } from "./ui.tsx";
import { Editor } from "./forms.tsx";
import type { Asset, Term } from "../shared/model.ts";
export function Reason({
  done,
  cancel,
}: {
  done: (s: string) => void;
  cancel: () => void;
}) {
  const [reason, set] = useState(""),
    [note, notes] = useState("");
  return (
    <Modal title="Reject image" close={cancel}>
      <section>
        <label>
          Reason (optional)
          <select value={reason} onChange={(e) => set(e.target.value)}>
            {[
              "",
              "Poor image quality",
              "Incorrect subject",
              "Duplicate or redundant",
              "Inaccurate representation",
              "Unwanted art direction",
              "Insufficient useful detail",
              "Other",
            ].map((x) => (
              <option key={x} value={x}>
                {x || "Skip reason"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Notes
          <textarea value={note} onChange={(e) => notes(e.target.value)} />
        </label>
      </section>
      <footer>
        <Button onClick={cancel}>Cancel</Button>
        <Button
          variant="danger"
          onClick={() => done([reason, note].filter(Boolean).join(" · "))}
        >
          Reject
        </Button>
      </footer>
    </Modal>
  );
}
export function Skip({
  skip,
  set,
}: {
  skip: boolean;
  set: (x: boolean) => void;
}) {
  return (
    <label className="row">
      <input
        type="checkbox"
        checked={skip}
        onChange={(e) => set(e.target.checked)}
      />
      Skip rejection reasons
    </label>
  );
}
export function Review({
  ids,
  start,
  terms,
  close,
  refresh,
  skip,
  set,
}: {
  ids: string[];
  start: number;
  terms: Term[];
  close: () => void;
  refresh: () => void;
  skip: boolean;
  set: (x: boolean) => void;
}) {
  const [index, go] = useState(start),
    [item, load] = useState<Asset>(),
    [edit, editing] = useState(false),
    [prompt, ask] = useState(false),
    [revision, reload] = useState(0),
    [busy, lock] = useState(false);
  const [undo, remember] = useState<{
    index: number;
    status: string;
    reason?: string;
  }>();
  const [width, size] = pref("inspector", 325);
  const [scale, zoom] = useState(1),
    [xy, pan] = useState([0, 0]);
  const id = ids[index],
    a = item?.id === id ? item : undefined;
  const next = () => go(index + 1);
  useEffect(() => {
    let active = true;
    zoom(1);
    pan([0, 0]);
    load(undefined);
    if (id)
      api("assets/" + id)
        .then((r) => {
          if (active) load(r);
        })
        .catch((e) => {
          if (active) alert(e);
        });
    if (ids[index + 1])
      new Image().src = "/api/assets/" + ids[index + 1] + "/file";
    return () => {
      active = false;
    };
  }, [id, revision]);
  async function decide(status: string, reason = "", back = false) {
    if (busy) return;
    if (!back && status === "rejected" && !skip && !prompt) {
      ask(true);
      return;
    }
    ask(false);
    lock(true);
    try {
      await api("assets/" + (back ? ids[undo!.index] : id) + "/decisions", {
        status,
        reason,
      });
      if (back) {
        go(undo!.index);
        reload(revision + 1);
        remember(undefined);
      } else if (a) {
        remember({
          index,
          status: a.status,
          reason: a.history.find((h) => h.stream === "human")?.reason,
        });
        next();
      }
      refresh();
    } catch (e) {
      alert(e);
    } finally {
      lock(false);
    }
  }
  const restore = () => undo && decide(undo.status, undo.reason, true);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        edit ||
        prompt ||
        busy ||
        e.repeat ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "u" && undo) restore();
      if (k === "arrowleft" && index) go(index - 1);
      if (!a) return;
      if (k === "a") decide("approved");
      if (k === "r") decide("rejected");
      if (k === "s" || k === "arrowright") next();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <Modal
      wide
      title={
        "Review  /  " + Math.min(index + 1, ids.length) + " of " + ids.length
      }
      close={close}
    >
      <div className="review">
        <div
          className="canvas"
          onWheel={(e) =>
            zoom(Math.min(12, Math.max(0.25, scale - e.deltaY * 0.002)))
          }
          onDoubleClick={() => {
            zoom(1);
            pan([0, 0]);
          }}
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button")) return;
            const start = [e.clientX, e.clientY];
            const move = (p: PointerEvent) =>
              pan([xy[0] + p.clientX - start[0], xy[1] + p.clientY - start[1]]);
            window.addEventListener("pointermove", move);
            window.addEventListener(
              "pointerup",
              () => window.removeEventListener("pointermove", move),
              { once: true },
            );
          }}
        >
          {!id ? (
            <h2>Review complete</h2>
          ) : a ? (
            <>
              <img
                draggable={false}
                style={{
                  transform:
                    "translate(" +
                    xy[0] +
                    "px," +
                    xy[1] +
                    "px) scale(" +
                    scale +
                    ")",
                }}
                src={a.file}
              />
              <div className="zoom row">
                <Button
                  title="Zoom out"
                  onClick={() => zoom(Math.max(0.25, scale / 1.3))}
                >
                  <ZoomOut />
                </Button>
                <Button
                  onClick={() => {
                    zoom(1);
                    pan([0, 0]);
                  }}
                >
                  Fit
                </Button>
                <Button
                  title="Zoom in"
                  onClick={() => zoom(Math.min(12, scale * 1.3))}
                >
                  <ZoomIn />
                </Button>
              </div>
            </>
          ) : (
            "Loading…"
          )}
        </div>
        {a && (
          <>
            <i
              className="grip"
              onPointerDown={(e) =>
                grip(e, (d) => size(Math.min(600, Math.max(260, width - d))))
              }
            />
            <section style={{ width }}>
              <h2>{a.meta.title}</h2>
              <p>
                {a.width} × {a.height} · {a.original}
              </p>
              <div className="row">
                <Status value={a.status} />
                <Button onClick={() => editing(true)}>
                  <Edit3 />
                  Edit
                </Button>
              </div>
              <h3>
                AI assessment <Score a={a} />
              </h3>
              <p>{a.rationale || "No review yet"}</p>
              <h3>Subjects</h3>
              {a.subjects
                .map((x) => terms.find((t) => String(t.id) === x)?.name)
                .join(", ")}
              <p>{a.tags.join(" · ")}</p>
              {Object.entries(a.meta)
                .filter(([k, v]) => k !== "title" && v)
                .map(([k, v]) => (
                  <div key={k}>
                    <h3>{k}</h3>
                    {v}
                  </div>
                ))}
              {a.sources.map((s, i) => (
                <div key={i}>
                  <h3>Source {i + 1}</h3>
                  {Object.entries(s)
                    .filter((x) => x[1])
                    .map(([k, v]) => (
                      <p key={k}>
                        {k} · {v}
                      </p>
                    ))}
                </div>
              ))}
              <h3>Asset ID</h3>
              {a.id}
              <p>{a.path}</p>
              {a.inputs.length > 0 && <>Inputs · {a.inputs.join(", ")}</>}
              <h3>History</h3>
              {a.history.map((h) => (
                <p key={h.id}>
                  {h.reviewer} · {h.value} {h.score} ·{" "}
                  {new Date(h.time).toLocaleString()}
                  <br />
                  {h.targetStyle} {h.reason}
                </p>
              ))}
              <Button
                onClick={async () => {
                  const kind = a.kind === "concept" ? "reference" : "concept";
                  if (
                    confirm(
                      "Move this file to the " +
                        kind +
                        " library and return it to pending review? History and metadata will be retained.",
                    )
                  )
                    try {
                      await api("assets/" + id + "/reclassify", {
                        kind,
                        confirm: true,
                      });
                      refresh();
                      close();
                    } catch (e) {
                      alert(e);
                    }
                }}
              >
                Change asset type
              </Button>
              {a.status !== "pending" && (
                <Button onClick={() => decide("pending")}>
                  <RotateCcw />
                  Reopen
                </Button>
              )}
              {a.status === "rejected" && (
                <Button
                  variant="danger"
                  onClick={async () => {
                    if (
                      confirm(
                        "Permanently delete this original from the library and its thumbnail? Only metadata will remain.",
                      )
                    )
                      try {
                        await api("assets/" + id + "/purge", { confirm: true });
                        refresh();
                        close();
                      } catch (e) {
                        alert(e);
                      }
                  }}
                >
                  <Trash2 />
                  Purge
                </Button>
              )}
            </section>
          </>
        )}
      </div>
      <footer>
        <Skip skip={skip} set={set} />
        <div style={{ flex: 1 }} />
        <Button disabled={!index || busy} onClick={() => go(index - 1)}>
          <ArrowLeft />
          Previous
        </Button>
        <Button disabled={!undo || busy} onClick={restore}>
          <Undo2 />
          Undo · U
        </Button>
        {id ? (
          <>
            <Button disabled={!a || busy} onClick={next}>
              <SkipForward />
              Skip · S
            </Button>
            <Button
              variant="danger"
              disabled={!a || busy}
              onClick={() => decide("rejected")}
            >
              <X />
              Reject · R
            </Button>
            <Button
              variant="approve"
              disabled={!a || busy}
              onClick={() => decide("approved")}
            >
              <Check />
              Approve · A
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        )}
      </footer>
      {edit && a && (
        <Editor
          a={a}
          kind={a.kind}
          terms={terms}
          close={() => editing(false)}
          refresh={() => {
            reload(revision + 1);
            refresh();
          }}
        />
      )}
      {prompt && (
        <Reason
          cancel={() => ask(false)}
          done={(reason) => decide("rejected", reason)}
        />
      )}
    </Modal>
  );
}
