import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
export function database(root: string, filename = "library.sqlite") {
  const data = join(root, "Tools/ArtLibrary/data"),
    cache = join(root, "Tools/ArtLibrary/cache/thumbnails");
  for (const dir of [
    data,
    cache,
    join(data, "backups"),
    join(root, "References/Library"),
    join(root, "ConceptArt/Library"),
  ])
    mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(data, filename));
  db.exec(
    "PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;",
  );
  const all = (sql: string, ...params: any[]): any[] =>
    db.prepare(sql).all(...params);
  const one = (sql: string, ...params: any[]) => all(sql, ...params)[0];
  const run = (sql: string, ...params: any[]) => db.prepare(sql).run(...params);
  function transaction<T>(fn: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  for (const version of [1, 2]) {
    if (one("pragma user_version").user_version < version)
      transaction(() =>
        db.exec(
          readFileSync(
            new URL("../migrations/00" + version + ".sql", import.meta.url),
            "utf8",
          ),
        ),
      );
  }
  return { db, all, one, run, transaction, root, data, cache };
}
export type Store = ReturnType<typeof database>;
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Object.assign(new Error(message), { statusCode: 400 });
}
