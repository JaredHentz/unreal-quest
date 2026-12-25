import { check, type Store } from "./database.ts";
import {
  groups,
  classes,
  stages,
  common,
  concept,
  sourceFields,
  type Fields,
  type Asset,
} from "../shared/model.ts";
import sharp from "sharp";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, existsSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
type Body = Record<string, any>;
const now = () => new Date().toISOString();
const normalized = (s: string) => s.trim().normalize("NFKC").toLowerCase();
function strings(values: unknown): string[] {
  check(
    Array.isArray(values) &&
      values.every((x) => typeof x === "string" && x.trim()),
    "Expected a list of nonempty strings",
  );
  return [...new Set(values.map((x) => x.trim()))];
}
function fields(data: Body, keys: string[]) {
  const out: Fields = {};
  for (const k of keys)
    if (Object.hasOwn(data, k)) {
      check(typeof data[k] === "string", "Expected text for " + k);
      out[k] = data[k];
    }
  return out;
}
export function indexAsset(
  store: Store,
  id: string,
  original: string,
  meta: Fields,
) {
  store.run("DELETE FROM search WHERE id=?", id);
  const sources = store.all(
    "SELECT details FROM sources WHERE asset=? ORDER BY id",
    id,
  );
  store.run(
    "INSERT INTO search VALUES(?,?)",
    id,
    [original, ...Object.values(meta), ...sources.map((s) => s.details)].join(
      " ",
    ),
  );
}
export function library(store: Store) {
  const { all, one, run, root, cache, transaction } = store;
  function current(id: string) {
    const row = one("SELECT * FROM library WHERE id=?", id);
    check(row, "Asset unavailable");
    return row;
  }
  function detail(row: any): Asset {
    const terms = all(
      "SELECT category,name,id FROM terms JOIN links ON term=id WHERE asset=?",
      row.id,
    );
    const base = "/api/assets/" + row.id;
    return {
      ...row,
      meta: JSON.parse(row.meta),
      file: base + "/file",
      thumbnail: base + "/thumbnail",
      ...Object.fromEntries(
        groups.map((g) => [
          g,
          terms
            .filter((t) => t.category === g)
            .map((t) => (g === "tags" ? t.name : String(t.id))),
        ]),
      ),
      inputs: all("SELECT input FROM inputs WHERE asset=?", row.id).map(
        (x) => x.input,
      ),
      sources: all(
        "SELECT details FROM sources WHERE asset=? ORDER BY id",
        row.id,
      ).map((x) => JSON.parse(x.details)),
      history: all(
        "SELECT * FROM events WHERE asset=? ORDER BY id DESC",
        row.id,
      ),
    };
  }
  function term(b: Body) {
    const { id, category, name, parent = null } = b;
    check(groups.includes(category), "Invalid category");
    const old =
      id && one("SELECT * FROM terms WHERE id=? AND category=?", id, category);
    check(!id || old, "Unknown term");
    if (id && b.remove) {
      if (b.merge) {
        check(
          category === "tags" &&
            Number(b.merge) !== Number(id) &&
            one("SELECT id FROM terms WHERE id=? AND category='tags'", b.merge),
          "Choose a different tag",
        );
        run(
          "INSERT OR IGNORE INTO links SELECT asset,? FROM links WHERE term=?",
          b.merge,
          id,
        );
      }
      if (category === "subjects")
        check(
          !one("SELECT asset FROM links WHERE term=?", id) &&
            !one("SELECT id FROM terms WHERE parent=?", id),
          "Reassign assets and child subjects first",
        );
      run("DELETE FROM links WHERE term=?", id);
      run("DELETE FROM terms WHERE id=?", id);
      return { id };
    }
    check(typeof name === "string" && name.trim(), "Enter a name");
    if (parent !== null) {
      check(
        category === "subjects" &&
          one(
            "SELECT id FROM terms WHERE category='subjects' AND id=?",
            parent,
          ),
        "Invalid parent",
      );
      if (id)
        check(
          !one(
            "WITH RECURSIVE tree(i) AS (SELECT id FROM terms WHERE id=? UNION SELECT id FROM terms JOIN tree ON parent=i) SELECT i FROM tree WHERE i=CAST(? AS INTEGER)",
            id,
            parent,
          ),
          "Subject cycle",
        );
    }
    const values = [
      name.trim(),
      normalized(name),
      parent,
      b.description ?? old?.description ?? "",
    ];
    if (id)
      run(
        "UPDATE terms SET name=?,normalized=?,parent=?,description=? WHERE id=?",
        ...values,
        id,
      );
    else
      return {
        id: run(
          "INSERT INTO terms(name,normalized,parent,description,category) VALUES(?,?,?,?,?)",
          ...values,
          category,
        ).lastInsertRowid,
      };
    return { id };
  }
  function edit(id: string, b: Body) {
    const a = detail(current(id));
    check(
      !b.kind || b.kind === a.kind,
      "Use the reclassify endpoint to change kind",
    );
    const meta = {
      ...a.meta,
      ...fields(b, [
        ...common,
        ...(a.kind === "concept" ? concept : ["authenticity"]),
      ]),
    };
    check(meta.title?.trim(), "Title required");
    if (a.kind === "reference")
      check(classes.includes(meta.authenticity), "Unknown authenticity");
    else check(stages.includes(meta.stage), "Unknown stage");
    for (const g of groups) {
      if (b[g] === undefined) continue;
      const op = b[g + "Mode"] ?? "replace";
      check(["replace", "add", "remove"].includes(op), "Invalid edit mode");
      if (op === "replace")
        run(
          "DELETE FROM links WHERE asset=? AND term IN (SELECT id FROM terms WHERE category=?)",
          id,
          g,
        );
      for (const val of strings(b[g])) {
        let t =
          g === "tags"
            ? one(
                "SELECT id FROM terms WHERE category='tags' AND normalized=?",
                normalized(val),
              )
            : one("SELECT id FROM terms WHERE category=? AND id=?", g, val);
        if (!t && g === "tags" && op !== "remove")
          t = term({ category: g, name: val });
        check(t, "Unknown " + g + ": " + val);
        run(
          op === "remove"
            ? "DELETE FROM links WHERE asset=? AND term=?"
            : "INSERT OR IGNORE INTO links VALUES(?,?)",
          id,
          t.id,
        );
      }
    }
    check(
      one(
        "SELECT 1 FROM links JOIN terms ON term=id WHERE asset=? AND category='subjects'",
        id,
      ),
      "At least one subject required",
    );
    if (b.inputs !== undefined) {
      check(a.kind === "concept", "Only concepts can have inputs");
      run("DELETE FROM inputs WHERE asset=?", id);
      for (const input of strings(b.inputs)) {
        check(
          one("SELECT id FROM assets WHERE id=?", input),
          "Unknown input ID",
        );
        check(
          !one(
            "WITH RECURSIVE ancestors(i) AS (SELECT ? UNION SELECT input FROM inputs JOIN ancestors ON asset=i) SELECT i FROM ancestors WHERE i=?",
            input,
            id,
          ),
          "Concept cycle",
        );
        run("INSERT INTO inputs VALUES(?,?)", id, input);
      }
    }
    if (b.sources !== undefined) {
      check(Array.isArray(b.sources), "Expected source list");
      if (!b.appendSources) run("DELETE FROM sources WHERE asset=?", id);
      for (const src of b.sources) {
        const data = fields(src, sourceFields);
        data.rights ||= "Unknown";
        run(
          "INSERT OR IGNORE INTO sources(asset,details) VALUES(?,?)",
          id,
          JSON.stringify(data),
        );
      }
    }
    run(
      "UPDATE assets SET meta=?,updated=? WHERE id=?",
      JSON.stringify(meta),
      now(),
      id,
    );
    indexAsset(store, id, a.original, meta);
  }
  function event(id: string, b: Body, ai: boolean) {
    const row = current(id),
      value = ai ? b.recommendation : b.status;
    check(
      (ai ? ["keep", "flag"] : ["approved", "rejected", "pending"]).includes(
        value,
      ),
      "Invalid decision",
    );
    if (ai) {
      check(
        b.reviewer?.trim() && b.rationale?.trim(),
        "Reviewer and rationale required",
      );
      check(
        value === "keep"
          ? Number.isInteger(b.score) && b.score >= 1 && b.score <= 5
          : b.score == null,
        "Keep requires 1–5 and flag requires no score",
      );
    }
    run(
      "INSERT INTO events(asset,stream,reviewer,time,value,reason,score,rubric,targetStyle) VALUES(?,?,?,?,?,?,?,?,?)",
      id,
      ai ? "ai" : "human",
      b.reviewer || "Local curator",
      now(),
      value,
      (ai ? b.rationale : b.reason) || "",
      ai ? (b.score ?? null) : null,
      ai ? row.kind : null,
      ai ? (b.targetStyle ?? null) : null,
    );
    run("UPDATE assets SET updated=? WHERE id=?", now(), id);
  }
  async function ingest(bytes: Buffer, original: string, b: Body) {
    const hash = createHash("sha256").update(bytes).digest("hex");
    check(["reference", "concept"].includes(b.kind), "Choose an asset type");
    const image = sharp(bytes, { limitInputPixels: 120000000 });
    const { format, width, height } = await image.metadata().catch(() => {
      throw Object.assign(new Error("Unreadable image"), { statusCode: 400 });
    });
    check(
      ["png", "jpeg", "webp", "gif", "avif", "heif"].includes(format),
      "Unsupported image format",
    );
    const thumb = await image
      .rotate()
      .resize(480, 480, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer();
    const path =
      (b.kind === "reference" ? "References" : "ConceptArt") +
      "/Library/" +
      hash +
      "." +
      (format === "heif" ? "avif" : format);
    const full = join(root, path),
      preview = join(cache, hash + ".webp");
    let wrote = false;
    try {
      return transaction(() => {
        const old = one("SELECT * FROM assets WHERE hash=?", hash);
        if (old) {
          check(!old.purged, "Previously purged hash");
          check(old.kind === b.kind, "Duplicate in another library");
          edit(old.id, {
            subjects: b.subjects,
            tags: b.tags,
            collections: b.collections,
            subjectsMode: "add",
            tagsMode: "add",
            collectionsMode: "add",
            sources: b.sources,
            appendSources: true,
          });
          return { ...detail(current(old.id)), duplicate: true };
        }
        const id = randomUUID();
        run(
          "INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)",
          id,
          b.kind,
          hash,
          path,
          original,
          width,
          height,
          bytes.length,
          now(),
          now(),
          JSON.stringify(
            b.kind === "concept"
              ? { stage: "Exploration" }
              : { authenticity: "Unknown" },
          ),
        );
        edit(id, { ...b, title: b.title || original });
        if (existsSync(full))
          check(
            createHash("sha256").update(readFileSync(full)).digest("hex") ===
              hash,
            "File conflict",
          );
        else {
          writeFileSync(full, bytes, { flag: "wx" });
          wrote = true;
        }
        writeFileSync(preview, thumb);
        return detail(current(id));
      });
    } catch (e) {
      if (wrote) rmSync(full, { force: true });
      throw e;
    }
  }
  function query(q: Body) {
    const where: string[] = [],
      params: any[] = [];
    const add = (sql: string, x: any) => {
      where.push(sql);
      params.push(x);
    };
    for (const key of ["kind", "recommendation", "id"])
      if (q[key]) add(key + "=?", q[key]);
    if (q.subject)
      (add(
        "id IN (WITH RECURSIVE tree(i) AS (SELECT id FROM terms WHERE category='subjects' AND (id=? OR normalized=?) UNION SELECT id FROM terms JOIN tree ON parent=i) SELECT asset FROM links JOIN tree ON term=i)",
        q.subject,
      ),
        params.push(normalized(q.subject)));
    if (q.tag)
      add(
        "id IN (SELECT asset FROM links JOIN terms ON term=id WHERE category='tags' AND normalized=?)",
        normalized(q.tag),
      );
    if (q.collection)
      add(
        "id IN (SELECT asset FROM links JOIN terms ON term=id WHERE category='collections' AND id=?)",
        q.collection,
      );
    if (q.minScore) add("score>=?", Number(q.minScore));
    for (const k of ["authenticity", "stage", "direction"])
      if (q[k]) add("json_extract(meta,'$." + k + "')=?", q[k]);
    const tokens = q.q?.match(/[\p{L}\p{N}]+/gu);
    if (tokens)
      add(
        "id IN (SELECT id FROM search WHERE search MATCH ?)",
        tokens.map((x: string) => '"' + x + '"*').join(" AND "),
      );
    const base = " FROM library WHERE " + (where.join(" AND ") || "1");
    const counts: Record<string, number> = { all: 0 };
    for (const r of all(
      "SELECT status,count(*) n" + base + " GROUP BY status",
      ...params,
    )) {
      counts[r.status] = r.n;
      counts.all += r.n;
    }
    const status = q.status || "approved";
    const sql = base + (status === "all" ? "" : " AND status=?");
    if (status !== "all") params.push(status);
    const sort = new Map([
      ["title", "json_extract(meta,'$.title') COLLATE NOCASE"],
      ["created", "created"],
      ["score", "score"],
      ["status", "status"],
      ["updated", "updated"],
    ]).get(q.sort);
    const order =
      (sort
        ? sort + (q.desc === "false" ? " ASC" : " DESC")
        : "(recommendation='unreviewed'),created DESC") + ",id";
    if (q.ids === "true")
      return all("SELECT id" + sql + " ORDER BY " + order, ...params).map(
        (x) => x.id,
      );
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
    return {
      counts,
      total: counts[status] || 0,
      items: all(
        "SELECT *" + sql + " ORDER BY " + order + " LIMIT ? OFFSET ?",
        ...params,
        limit,
        Math.max(0, Number(q.offset) || 0),
      ).map(detail),
    };
  }
  return { query, term, event, edit, ingest, detail, current };
}
