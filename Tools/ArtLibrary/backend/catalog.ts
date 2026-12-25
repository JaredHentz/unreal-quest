import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  linkSync,
  copyFileSync,
  constants,
  mkdirSync,
  renameSync,
  rmSync,
  readdirSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { database, check, type Store } from "./database.ts";
import { indexAsset } from "./library.ts";

const folder = "Tools/ArtLibrary";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const digest = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");
type Row = Record<string, any>;
const relations = {
  links: "term",
  inputs: "input",
  sources: "id",
  events: "id",
};
const tables = Object.keys(relations) as (keyof typeof relations)[];
function verifyOriginal(root: string, a: Row) {
  const base = a.kind === "reference" ? "References" : "ConceptArt";
  check(
    uuid.test(a.id) &&
      /^[a-f0-9]{64}$/.test(a.hash) &&
      a.path === base + "/Library/" + a.hash + "." + a.path.split(".").pop() &&
      /\.(png|jpeg|webp|gif|avif)$/.test(a.path),
    "Invalid managed asset " + a.id,
  );
  if (a.purged !== null) return false;
  const file = join(root, a.path);
  check(
    existsSync(file) && digest(readFileSync(file)) === a.hash,
    "Missing or damaged original " +
      a.path +
      ". Run git lfs pull or recover it from backup.",
  );
  return true;
}

// Read a single SQLite snapshot. Only canonical tables go into Git.
function snapshot(root: string) {
  const db = new DatabaseSync(join(root, folder, "data/library.sqlite"), {
    readOnly: true,
  });
  try {
    db.exec("BEGIN");
    check(
      db.prepare("PRAGMA user_version").get()?.user_version === 2,
      "Unsupported database version",
    );
    check(
      !db.prepare("PRAGMA foreign_key_check").get(),
      "Broken database links",
    );
    const files = new Map<string, string>();
    const manifest = {
      version: 1,
      schema: 2,
      sequences: db
        .prepare("SELECT * FROM sqlite_sequence ORDER BY name")
        .all(),
      files: {} as Record<string, string>,
    };
    function add(name: string, value: unknown) {
      const text = json(value);
      files.set(name, text);
      manifest.files[name] = digest(text);
    }
    add("terms.json", db.prepare("SELECT * FROM terms ORDER BY id").all());
    let originals = 0;
    const assets = db.prepare("SELECT * FROM assets ORDER BY id").all();
    for (const a of assets) {
      if (verifyOriginal(root, a)) originals++;
      const record: Row = { asset: { ...a, meta: JSON.parse(String(a.meta)) } };
      for (const key of tables) {
        const rows = db
          .prepare(
            "SELECT * FROM " +
              key +
              " WHERE asset=? ORDER BY " +
              relations[key],
          )
          .all(a.id);
        record[key] =
          key === "sources"
            ? rows.map((s) => ({
                ...s,
                details: JSON.parse(String(s.details)),
              }))
            : rows;
      }
      add("assets/" + a.id + ".json", record);
    }
    files.set("manifest.json", json(manifest));
    return { files, counts: { assets: assets.length, originals } };
  } finally {
    db.close();
  }
}
export function exportCatalog(root: string, verifyOnly = false) {
  const { files, counts } = snapshot(root);
  const dir = join(root, folder, "catalog");
  if (!verifyOnly) mkdirSync(join(dir, "assets"), { recursive: true });
  for (const name of existsSync(join(dir, "assets"))
    ? readdirSync(join(dir, "assets"))
    : []) {
    check(
      !name.endsWith(".json") || files.has("assets/" + name),
      "Catalog has records absent from this database. Reconcile before exporting: " +
        name,
    );
  }
  for (const [name, text] of files) {
    const path = join(dir, name);
    if (
      existsSync(path) &&
      readFileSync(path, "utf8").replaceAll("\r\n", "\n") === text
    )
      continue;
    check(!verifyOnly, "Catalog differs from database: " + name);
    const temp = path + "." + randomUUID() + ".tmp";
    try {
      writeFileSync(temp, text, { flag: "wx" });
      renameSync(temp, path);
    } finally {
      rmSync(temp, { force: true });
    }
  }
  return counts;
}

function insert(store: Store, table: string, rows: Row[]) {
  // Column names come from the migrated database, never from catalog data.
  const cols = store.all("PRAGMA table_info(" + table + ")").map((c) => c.name);
  const stmt = store.db.prepare(
    "INSERT INTO " + table + " VALUES (" + cols.map(() => "?").join(",") + ")",
  );
  for (const row of rows) {
    check(
      Object.keys(row).length === cols.length &&
        cols.every((k) => Object.hasOwn(row, k)),
      "Invalid columns in " + table,
    );
    stmt.run(...cols.map((k) => row[k]));
  }
}
export function restoreCatalog(root: string) {
  const dir = join(root, folder, "catalog"),
    data = join(root, folder, "data"),
    target = join(data, "library.sqlite");
  check(
    !["", "-wal", "-shm", "-journal"].some((s) => existsSync(target + s)),
    "Existing database or sidecars. Restore only into a fresh data directory.",
  );
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  check(
    manifest.version === 1 && manifest.schema === 2,
    "Unsupported catalog version",
  );
  function load(name: string) {
    const text = readFileSync(join(dir, name), "utf8").replaceAll("\r\n", "\n");
    check(
      digest(text) === manifest.files[name],
      "Catalog checksum mismatch: " + name,
    );
    return JSON.parse(text);
  }
  const terms = load("terms.json");
  const names = (
    existsSync(join(dir, "assets")) ? readdirSync(join(dir, "assets")) : []
  ).filter((n) => n.endsWith(".json"));
  check(
    names.length + 1 === Object.keys(manifest.files).length,
    "Incomplete catalog",
  );
  let originals = 0;
  const records = names.map((name) => {
    const row = load("assets/" + name);
    check(name === row.asset.id + ".json", "Incorrect record ID");
    if (verifyOriginal(root, row.asset)) originals++;
    return row;
  });
  const tmp = "restore-" + randomUUID() + ".sqlite";
  try {
    const store = database(root, tmp);
    try {
      store.transaction(() => {
        store.db.exec("PRAGMA defer_foreign_keys=ON; DELETE FROM terms;");
        insert(store, "terms", terms);
        insert(
          store,
          "assets",
          records.map(({ asset: a }) => ({
            ...a,
            meta: JSON.stringify(a.meta),
          })),
        );
        for (const key of tables) {
          const rows = records.flatMap((r) =>
            r[key].map((v: Row) => {
              check(v.asset === r.asset.id, "Incorrect relationship owner");
              return key === "sources"
                ? { ...v, details: JSON.stringify(v.details) }
                : v;
            }),
          );
          insert(store, key, rows);
        }
        store.db.exec("DELETE FROM sqlite_sequence");
        insert(store, "sqlite_sequence", manifest.sequences);
        for (const { asset: a } of records)
          indexAsset(store, a.id, a.original, a.meta);
        check(
          !store.one("PRAGMA foreign_key_check") &&
            store.one("PRAGMA integrity_check").integrity_check === "ok",
          "Invalid restored database",
        );
      });
      store.db.exec("PRAGMA journal_mode=DELETE");
    } finally {
      store.db.close();
    }
    // Publish only a complete database, without overwriting a concurrent launch.
    try {
      linkSync(join(data, tmp), target);
    } catch (error) {
      if (
        !["EPERM", "ENOTSUP", "EOPNOTSUPP"].includes(
          (error as NodeJS.ErrnoException).code ?? "",
        )
      )
        throw error;
      copyFileSync(join(data, tmp), target, constants.COPYFILE_EXCL);
    }
    return { assets: records.length, originals };
  } finally {
    for (const s of ["", "-wal", "-shm", "-journal"])
      rmSync(join(data, tmp + s), { force: true });
  }
}
export function restoreOnFirstLaunch(root: string) {
  if (
    !existsSync(join(root, folder, "data/library.sqlite")) &&
    existsSync(join(root, folder, "catalog"))
  )
    restoreCatalog(root);
}
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const root = resolve(import.meta.dirname, "../../..");
  const mode = process.argv[2];
  check(
    ["export", "restore", "verify"].includes(mode),
    "Use pnpm catalog export, restore or verify",
  );
  console.log(
    mode,
    mode === "restore"
      ? restoreCatalog(root)
      : exportCatalog(root, mode === "verify"),
  );
}
