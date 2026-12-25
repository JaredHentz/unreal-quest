import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  Images,
  PanelLeft,
  CheckCircle2,
  Clock3,
  XCircle,
  Flag,
  Folder,
  Settings2,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Search,
  SlidersHorizontal,
  Plus,
  LayoutGrid,
  List,
  Play,
  Database,
  Check,
  X,
  Edit3,
  ArrowDown,
  ArrowUp,
  Sparkles,
  Image as Picture,
  Columns3,
  FolderTree,
  CloudUpload,
  HardDrive,
  Layers,
  FilterX,
} from "lucide-react";
import {
  directions,
  classes,
  stages,
  type Term,
  type Results,
  type Asset,
  type Fields,
} from "../shared/model.ts";
import { Button, Modal, api, pref, Status, Score, grip } from "./ui.tsx";
import { Editor, Manage } from "./forms.tsx";
import { Review, Reason, Skip } from "./review.tsx";
import "./style.css";
const queues = [
  ["all", "All assets", Images],
  ["pending", "Pending", Clock3],
  ["approved", "Approved", CheckCircle2],
  ["rejected", "Rejected", XCircle],
  ["flag", "Flagged", Flag],
] as const;
const blank = { items: [], counts: {}, total: 0 };
function App() {
  const [kind, library] = pref("kind", "reference"),
    [view, layout] = pref("view", "table"),
    [thumb, resize] = pref("thumb", 58),
    [density, dense] = pref("density", 10),
    [skip, setSkip] = pref("skip", true);
  const [width, size] = pref("sidebar", 228),
    [hidden, hide] = pref("hidden", false),
    [widths, column] = pref<Record<string, number>>("columns", {}),
    [off, toggle] = pref<string[]>("off", []);
  const [terms, setTerms] = useState<Term[]>([]),
    [result, show] = useState<Results>(blank),
    [filters, filter] = useState<Fields>({}),
    [page, turn] = useState(0),
    [selected, select] = useState<string[]>([]),
    [rev, bump] = useState(0),
    [menu, open] = useState(""),
    [files, upload] = useState<File[]>([]),
    [editing, edit] = useState<Asset>(),
    [reject, ask] = useState<Asset>(),
    [queue, review] = useState<{ ids: string[]; start: number }>(),
    [collapsed, fold] = useState<number[]>([]),
    [error, warn] = useState(""),
    [loading, load] = useState(true);
  const reference = kind === "reference",
    limit = 50;
  const params = new URLSearchParams({
    kind,
    status: "all",
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
  }).toString();
  const refresh = () => bump((x) => x + 1);
  const close = () => {
    open("");
    edit(undefined);
    upload([]);
  };
  const shared = { close, refresh, terms };
  useEffect(() => {
    api("terms")
      .then((x) => setTerms(x.terms))
      .catch((e) => warn(String(e)));
  }, [rev]);
  useEffect(() => {
    let active = true;
    load(true);
    const t = setTimeout(
      () =>
        api("assets?" + params + "&offset=" + page * limit)
          .then((r) => {
            if (active) {
              show(r);
              load(false);
              if (page && page * limit >= r.total) turn(0);
            }
          })
          .catch((e) => {
            if (active) warn(String(e));
          }),
      filters.q ? 150 : 0,
    );
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [params, page, rev]);
  function change(p: Fields, reset = false) {
    filter(reset ? p : { ...filters, ...p });
    turn(0);
    select([]);
  }
  function switchKind(k: string) {
    library(k);
    change({}, true);
    show(blank);
  }
  async function start(id?: string) {
    try {
      const ids: string[] =
        !id && selected.length
          ? selected
          : await api("assets?" + params + "&ids=true");
      if (ids.length)
        review({ ids, start: id ? Math.max(ids.indexOf(id), 0) : 0 });
    } catch (e) {
      warn(String(e));
    }
  }
  async function decide(a: Asset, status: string, reason = "") {
    if (status === "rejected" && !skip && !reject) {
      ask(a);
      return;
    }
    ask(undefined);
    try {
      await api("assets/" + a.id + "/decisions", { status, reason });
      refresh();
    } catch (e) {
      warn(String(e));
    }
  }
  async function bulk(status: string) {
    if (
      !confirm(
        status +
          " · Apply this decision to " +
          selected.length +
          " selected assets across all pages?",
      )
    )
      return;
    try {
      await api(
        "assets/bulk",
        { ids: selected, decision: { status }, confirm: true },
        "PATCH",
      );
      select([]);
      refresh();
    } catch (e) {
      warn(String(e));
    }
  }
  function check(ids: string[], yes: boolean) {
    select(
      yes
        ? [...new Set([...selected, ...ids])]
        : selected.filter((x) => !ids.includes(x)),
    );
  }
  const checkbox = (a: Asset) => (
    <input
      type="checkbox"
      aria-label={"Select " + a.meta.title}
      checked={selected.includes(a.id)}
      onChange={(e) => check([a.id], e.target.checked)}
    />
  );
  const actions = (a: Asset) => (
    <div className="row actions">
      <Button
        title="Edit metadata"
        variant="ghost"
        onClick={() => {
          edit(a);
          open("editor");
        }}
      >
        <Edit3 />
      </Button>
      <Button
        title="Reject"
        variant="ghost"
        onClick={() => decide(a, "rejected")}
      >
        <X />
      </Button>
      <Button
        title="Approve"
        variant="ghost"
        onClick={() => decide(a, "approved")}
      >
        <Check />
      </Button>
    </div>
  );
  const name = (id: string) => terms.find((t) => String(t.id) === id)?.name;
  const allPage =
    result.items.length > 0 &&
    result.items.every((a) => selected.includes(a.id));
  const cols: ColumnDef<Asset>[] = [
    {
      id: "select",
      size: 42,
      header: () => (
        <input
          aria-label="Select page"
          type="checkbox"
          checked={allPage}
          onChange={(e) =>
            check(
              result.items.map((a) => a.id),
              e.target.checked,
            )
          }
        />
      ),
      cell: (c) => checkbox(c.row.original),
    },
    {
      id: "title",
      header: "Asset",
      size: 255,
      cell: ({ row: { original: a } }) => (
        <button className="asset row" onClick={() => start(a.id)}>
          <img
            loading="lazy"
            style={{ width: thumb * 1.45, height: thumb }}
            src={a.thumbnail}
          />
          <div>
            <b>{a.meta.title}</b>
            <small>
              {a.width} × {a.height} · {a.path.split(".").pop()?.toUpperCase()}
            </small>
          </div>
        </button>
      ),
    },
    {
      id: "subjects",
      header: "Subjects",
      size: 145,
      cell: (c) => c.row.original.subjects.map(name).join(", "),
    },
    {
      id: "tags",
      header: "Tags",
      size: 108,
      cell: (c) => c.row.original.tags.join(", ") || "—",
    },
    {
      id: "score",
      header: "AI score",
      size: 112,
      cell: (c) => <Score a={c.row.original} />,
    },
    {
      id: "status",
      header: "Status",
      size: 115,
      cell: (c) => <Status value={c.row.original.status} />,
    },
    {
      id: "created",
      header: "Added",
      size: 102,
      cell: (c) => new Date(c.row.original.created).toLocaleDateString(),
    },
    {
      id: "actions",
      header: "Actions",
      size: 121,
      cell: (c) => actions(c.row.original),
    },
  ];
  const table = useReactTable({
    data: result.items,
    columns: cols,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => r.id,
    state: { columnVisibility: Object.fromEntries(off.map((k) => [k, false])) },
  });
  function tree(parent: number | null, depth = 0): React.ReactNode {
    return terms
      .filter((t) => t.category === "subjects" && t.parent === parent)
      .map((t) => {
        const has = terms.some((x) => x.parent === t.id),
          closed = collapsed.includes(t.id);
        return (
          <React.Fragment key={t.id}>
            <div
              className={
                "tree row " + (filters.subject === String(t.id) ? "active" : "")
              }
              style={{ paddingLeft: depth * 14 }}
            >
              {has ? (
                <button
                  title="Expand or collapse"
                  onClick={() =>
                    fold(
                      closed
                        ? collapsed.filter((x) => x !== t.id)
                        : [...collapsed, t.id],
                    )
                  }
                >
                  {closed ? <ChevronRight /> : <ChevronDown />}
                </button>
              ) : (
                <span />
              )}
              <button
                className="row"
                onClick={() =>
                  change({
                    subject:
                      filters.subject === String(t.id) ? "" : String(t.id),
                  })
                }
              >
                <Folder />
                {t.name}
              </button>
            </div>
            {!closed && tree(t.id, depth + 1)}
          </React.Fragment>
        );
      });
  }
  const options = (key: string, title: string, values: string[]) => (
    <select
      aria-label={title}
      value={filters[key] || ""}
      onChange={(e) => change({ [key]: e.target.value })}
    >
      <option value="">{title}</option>
      {values.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
  const active = Object.entries(filters).filter(
    ([k, v]) => v && !["status", "sort", "desc", "q"].includes(k),
  );
  const queueName =
    filters.recommendation === "flag" ? "flag" : filters.status || "all";
  return (
    <div
      className="shell"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (
          (!menu || menu === "filters") &&
          !queue &&
          e.dataTransfer.files.length
        ) {
          upload([...e.dataTransfer.files]);
          open("editor");
        }
      }}
    >
      <header className="top">
        <div className="brand row">
          <span>
            <Layers />
          </span>
          Art Library
        </div>
        <div className="segment">
          <Button
            variant="ghost"
            className={reference ? "on" : ""}
            onClick={() => switchKind("reference")}
          >
            <Picture />
            References
          </Button>
          <Button
            variant="ghost"
            className={!reference ? "on" : ""}
            onClick={() => switchKind("concept")}
          >
            <Sparkles />
            Concept art
          </Button>
        </div>
        <div className="grow" />
        <Button
          title="Settings & backups"
          variant="ghost"
          onClick={() => open("settings")}
        >
          <Settings2 />
        </Button>
        <Button variant="primary" onClick={() => open("editor")}>
          <Plus />
          Import
        </Button>
      </header>
      <main>
        {!hidden && (
          <>
            <aside style={{ width }}>
              <div className="nav">
                <h3>Library</h3>
                {queues.map(([key, label, Icon]) => (
                  <button
                    key={key}
                    className={"row " + (queueName === key ? "active" : "")}
                    onClick={() =>
                      change(
                        key === "flag"
                          ? { recommendation: "flag", status: "all" }
                          : { status: key, recommendation: "" },
                      )
                    }
                  >
                    <Icon />
                    {label}
                    <span className="grow" />
                    {key !== "flag" && (result.counts[key] || 0)}
                  </button>
                ))}
                <h3>Subjects</h3>
                {tree(null)}
                <h3>
                  Collections{" "}
                  <button
                    title="Manage collections"
                    onClick={() => open("manage")}
                  >
                    <Plus />
                  </button>
                </h3>
                {terms
                  .filter((t) => t.category === "collections")
                  .map((t) => (
                    <button
                      className={
                        "row " +
                        (filters.collection === String(t.id) ? "active" : "")
                      }
                      key={t.id}
                      onClick={() =>
                        change({
                          collection:
                            filters.collection === String(t.id)
                              ? ""
                              : String(t.id),
                        })
                      }
                    >
                      <Folder />
                      {t.name}
                    </button>
                  ))}
                {!terms.some((t) => t.category === "collections") && (
                  <small>No collections yet</small>
                )}
              </div>
              <Button variant="ghost" onClick={() => open("manage")}>
                <FolderTree />
                Organize library
              </Button>
            </aside>
            <i
              className="grip"
              onPointerDown={(e) =>
                grip(e, (d) => size(Math.min(420, Math.max(180, width + d))))
              }
            />
          </>
        )}
        <article>
          <div className="toolbar row">
            <Button
              variant="ghost"
              title="Toggle sidebar"
              onClick={() => hide(!hidden)}
            >
              <PanelLeft />
            </Button>
            <h1>{queues.find((x) => x[0] === queueName)?.[1]}</h1>
            <span className="count">{result.total}</span>
            <div className="grow" />
            <Button onClick={() => start()} disabled={!result.total || loading}>
              <Play />
              Review{selected.length ? " " + selected.length : ""}
            </Button>
          </div>
          <div className="tools row">
            <div className="search row">
              <Search />
              <input
                placeholder="Search titles, notes, sources…"
                value={filters.q || ""}
                onChange={(e) => change({ q: e.target.value })}
              />
            </div>
            <Button
              className={menu === "filters" ? "on" : ""}
              onClick={() => open(menu === "filters" ? "" : "filters")}
            >
              <SlidersHorizontal />
              Filters
            </Button>
            <div className="grow" />
            <Button title="Display options" onClick={() => open("display")}>
              <Columns3 />
              Display
            </Button>
            <div className="segment">
              {[List, LayoutGrid].map((Icon, i) => (
                <Button
                  variant="ghost"
                  title={i ? "Gallery" : "Table"}
                  className={view === (i ? "gallery" : "table") ? "on" : ""}
                  key={i}
                  onClick={() => layout(i ? "gallery" : "table")}
                >
                  <Icon />
                </Button>
              ))}
            </div>
          </div>
          {menu === "filters" && (
            <div className="filters row">
              {options("recommendation", "AI review", [
                "unreviewed",
                "keep",
                "flag",
              ])}
              {options("minScore", "Minimum score", ["1", "2", "3", "4", "5"])}
              {options(
                "tag",
                "Any tag",
                terms.filter((t) => t.category === "tags").map((t) => t.name),
              )}
              {reference ? (
                options("authenticity", "Authenticity", classes)
              ) : (
                <>
                  {options("direction", "Direction", directions)}
                  {options("stage", "Stage", stages)}
                </>
              )}
              <Button onClick={() => change({}, true)}>Clear</Button>
            </div>
          )}
          {active.length > 0 && (
            <div className="filters row">
              {active.map(([k, v]) => (
                <Button key={k} onClick={() => change({ [k]: "" })}>
                  {["collection", "subject"].includes(k)
                    ? name(v)
                    : k === "minScore"
                      ? v + "+ stars"
                      : v}
                  <X />
                </Button>
              ))}
            </div>
          )}
          {selected.length > 0 && (
            <div className="bulk row">
              <Button variant="ghost" onClick={() => select([])}>
                <X />
              </Button>
              {selected.length} selected
              <Button onClick={() => open("bulk")}>
                <Edit3 />
                Edit
              </Button>
              <Button onClick={() => bulk("pending")}>Reopen</Button>
              <Button variant="danger" onClick={() => bulk("rejected")}>
                Reject
              </Button>
              <Button variant="approve" onClick={() => bulk("approved")}>
                Approve
              </Button>
            </div>
          )}
          {error && (
            <button className="error" onClick={() => warn("")}>
              {error} ×
            </button>
          )}
          <div className="scroll">
            {view === "table" ? (
              <table
                style={{
                  minWidth: table
                    .getVisibleLeafColumns()
                    .reduce((n, c) => n + (widths[c.id] || c.getSize()), 0),
                }}
              >
                <thead>
                  {table.getHeaderGroups().map((group) => (
                    <tr key={group.id}>
                      {group.headers.map((h) => {
                        const k = h.id,
                          w = widths[k] || h.getSize(),
                          sort = [
                            "title",
                            "score",
                            "status",
                            "created",
                          ].includes(k);
                        return (
                          <th style={{ width: w }} key={k}>
                            {sort ? (
                              <button
                                className="row"
                                onClick={() =>
                                  change({
                                    sort: k,
                                    desc:
                                      filters.sort === k &&
                                      filters.desc !== "false"
                                        ? "false"
                                        : "true",
                                  })
                                }
                              >
                                {String(h.column.columnDef.header)}
                                {filters.sort === k ? (
                                  filters.desc === "false" ? (
                                    <ArrowUp />
                                  ) : (
                                    <ArrowDown />
                                  )
                                ) : null}
                              </button>
                            ) : (
                              flexRender(
                                h.column.columnDef.header,
                                h.getContext(),
                              )
                            )}
                            {k !== "select" && (
                              <i
                                onPointerDown={(e) =>
                                  grip(e, (d) =>
                                    column({
                                      ...widths,
                                      [k]: Math.max(92, w + d),
                                    }),
                                  )
                                }
                              />
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className={selected.includes(row.id) ? "selected" : ""}
                    >
                      {row.getVisibleCells().map((c) => (
                        <td key={c.id} style={{ paddingBlock: density }}>
                          {flexRender(c.column.columnDef.cell, c.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div
                className="gallery"
                style={{
                  gap: density + 5,
                  gridTemplateColumns:
                    "repeat(auto-fill,minmax(" + thumb * 4 + "px,1fr))",
                }}
              >
                {result.items.map((a) => (
                  <div key={a.id}>
                    <button onClick={() => start(a.id)}>
                      <img loading="lazy" src={a.thumbnail} />
                    </button>
                    <div className="row">
                      {checkbox(a)}
                      <b>{a.meta.title}</b>
                    </div>
                    <div className="row">
                      <Status value={a.status} />
                      <Score a={a} />
                    </div>
                    {actions(a)}
                  </div>
                ))}
              </div>
            )}
            {!loading && !result.total && (
              <div className="empty">
                <Landscape />
                <h2>
                  {active.length || filters.q || queueName !== "all"
                    ? "No matching assets"
                    : reference
                      ? "Your reference library is empty"
                      : "Your concept library is empty"}
                </h2>
                {active.length || filters.q || queueName !== "all" ? (
                  <Button onClick={() => change({}, true)}>
                    <FilterX />
                    Clear filters
                  </Button>
                ) : (
                  <>
                    <p>
                      Drop images here or choose files to start your collection.
                    </p>
                    <Button variant="primary" onClick={() => open("editor")}>
                      <CloudUpload />
                      Import {reference ? "references" : "concept art"}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
          <footer>
            <small>
              {result.total
                ? page * limit +
                  1 +
                  "–" +
                  (page * limit + result.items.length) +
                  " of "
                : ""}
              {result.total} assets
            </small>
            <div className="grow" />
            <Button
              variant="ghost"
              title="Previous page"
              disabled={!page}
              onClick={() => turn(page - 1)}
            >
              <ChevronLeft />
            </Button>
            Page {page + 1} of {Math.max(1, Math.ceil(result.total / limit))}
            <Button
              variant="ghost"
              title="Next page"
              disabled={(page + 1) * limit >= result.total}
              onClick={() => turn(page + 1)}
            >
              <ChevronRight />
            </Button>
          </footer>
        </article>
      </main>
      {(menu === "editor" || menu === "bulk") && (
        <Editor
          {...shared}
          a={editing}
          ids={menu === "bulk" ? selected : undefined}
          files={menu === "editor" && !editing ? files : undefined}
          kind={kind}
        />
      )}
      {menu === "manage" && <Manage {...shared} />}
      {menu === "display" && (
        <Modal title="Display options" close={close}>
          <section>
            <label>
              Image size
              <input
                type="range"
                min={42}
                max={105}
                value={thumb}
                onChange={(e) => resize(+e.target.value)}
              />
            </label>
            <label>
              Row spacing
              <input
                type="range"
                min={4}
                max={20}
                value={density}
                onChange={(e) => dense(+e.target.value)}
              />
            </label>
            <h3>Visible columns</h3>
            {cols.slice(2).map((c) => (
              <label key={c.id} className="row">
                <input
                  type="checkbox"
                  checked={!off.includes(c.id!)}
                  onChange={(e) =>
                    toggle(
                      e.target.checked
                        ? off.filter((x) => x !== c.id)
                        : [...off, c.id!],
                    )
                  }
                />
                {c.id}
              </label>
            ))}
            <Button
              onClick={() => {
                column({});
                toggle([]);
                resize(58);
                dense(10);
              }}
            >
              Reset display
            </Button>
          </section>
        </Modal>
      )}
      {menu === "settings" && (
        <Modal title="Settings & backups" close={close}>
          <section>
            <h3>Review preferences</h3>
            <Skip skip={skip} set={setSkip} />
            <p>
              Single decisions take effect immediately. Keyboard shortcuts in
              review mode include A to approve, R to reject, S to skip and U to
              undo.
            </p>
            <h3>Private Git catalog</h3>
            <p>
              Save metadata and review history to Tools/ArtLibrary/catalog. This
              checks the originals and updates local files without committing or
              pushing.
            </p>
            <Button
              onClick={() =>
                api("catalog/export", {})
                  .then((x) =>
                    alert(
                      "Exported " +
                        x.assets +
                        " records. Verified " +
                        x.originals +
                        " originals.",
                    ),
                  )
                  .catch(alert)
              }
            >
              Export catalog
            </Button>
            <h3>Local backups</h3>
            <p>
              Daily snapshots keep the last 14 days of database backups in
              Tools/ArtLibrary/data/backups. Use a full export to include
              original images.
            </p>
            <div className="row">
              <Button
                onClick={() =>
                  api("backup", {})
                    .then((x) => alert("Saved " + x.name))
                    .catch(alert)
                }
              >
                <Database />
                Back up now
              </Button>
              <Button asChild>
                <a href="/api/export">Export JSON</a>
              </Button>
              <Button asChild>
                <a href="/api/export?full=true">
                  <HardDrive />
                  Full ZIP
                </a>
              </Button>
            </div>
          </section>
        </Modal>
      )}
      {queue && (
        <Review
          {...queue}
          refresh={refresh}
          terms={terms}
          skip={skip}
          set={setSkip}
          close={() => {
            review(undefined);
            select([]);
            refresh();
          }}
        />
      )}
      {reject && (
        <Reason
          cancel={() => ask(undefined)}
          done={(s) => decide(reject, "rejected", s)}
        />
      )}
    </div>
  );
}
function Landscape() {
  return (
    <svg
      className="landscape"
      viewBox="0 0 220 118"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="#405579" strokeWidth="1.4">
        <rect
          x="64"
          y="25"
          width="108"
          height="73"
          rx="7"
          transform="rotate(12 118 61)"
          fill="#1b2536"
        />
        <rect
          x="49"
          y="21"
          width="108"
          height="73"
          rx="7"
          transform="rotate(-11 103 57)"
          fill="#23324a"
        />
        <rect
          x="55"
          y="27"
          width="110"
          height="74"
          rx="7"
          fill="#182232"
          stroke="#6786bb"
        />
        <circle cx="82" cy="49" r="8" fill="#87b6ff" />
        <path
          d="M56 84L86 63L104 75L130 48L164 80V94Q164 100 158 100H62Q56 100 56 94Z"
          fill="#35558a"
        />
        <path
          d="M56 90L80 78L99 86L136 68L164 88V94Q164 100 158 100H62Q56 100 56 94Z"
          fill="#253e62"
        />
        <path
          d="M26 53H38M32 47V59M186 27H196M191 22V32M187 82H195M191 78V86"
          stroke="#729ad5"
        />
      </g>
    </svg>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
