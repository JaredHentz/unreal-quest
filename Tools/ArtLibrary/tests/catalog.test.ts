import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import sharp from "sharp";
import { app } from "../backend/routes.ts";
import { database } from "../backend/database.ts";
import { library } from "../backend/library.ts";
import { exportCatalog, restoreCatalog } from "../backend/catalog.ts";

test("catalog restores originals, links, reviews and search only into a clean library", async (t) => {
  const parent = mkdtempSync(join(tmpdir(), "art-catalog-"));
  const root = join(parent, "source"),
    copy = join(parent, "copy");
  t.after(() =>
    rmSync(parent, { recursive: true, force: true, maxRetries: 3 }),
  );
  const image = (background: string) =>
    sharp({ create: { width: 8, height: 8, channels: 3, background } })
      .png()
      .toBuffer();
  const store = database(root);
  const lib = library(store);
  const a = await lib.ingest(await image("red"), "red.png", {
    kind: "reference",
    title: "Redwood",
    subjects: ["2"],
    tags: ["tree"],
    sources: [{ origin: "fixture" }],
  });
  lib.event(
    a.id,
    {
      recommendation: "keep",
      score: 5,
      reviewer: "test",
      rationale: "visible",
    },
    true,
  );
  lib.event(a.id, { status: "approved" }, false);
  const b = await lib.ingest(await image("blue"), "blue.png", {
    kind: "concept",
    subjects: ["2"],
    inputs: [a.id],
    prompt: "test",
  });
  store.db.close();
  const source = await app(root);
  try {
    const res = await source.inject({
      url: "/api/catalog/export",
      method: "POST",
      payload: {},
    });
    assert.deepEqual(res.json(), { assets: 2, originals: 2 });
  } finally {
    await source.close();
  }
  for (const dir of [
    "Tools/ArtLibrary/catalog",
    "ConceptArt/Library",
    "References/Library",
  ])
    cpSync(join(root, dir), join(copy, dir), { recursive: true });
  const target = join(copy, "Tools/ArtLibrary/data/library.sqlite");
  const terms = join(copy, "Tools/ArtLibrary/catalog/terms.json");
  const bytes = readFileSync(terms);
  writeFileSync(terms, "[]");
  assert.throws(() => restoreCatalog(copy), /checksum/);
  writeFileSync(terms, bytes);
  writeFileSync(join(copy, a.path), "bad");
  assert.throws(() => restoreCatalog(copy), /damaged/);
  assert.ok(!existsSync(target));
  cpSync(join(root, a.path), join(copy, a.path));
  const restored = await app(copy);
  try {
    assert.deepEqual(exportCatalog(copy, true), { assets: 2, originals: 2 });
    assert.throws(() => restoreCatalog(copy), /Existing database/);
    assert.equal((await restored.inject(a.thumbnail)).statusCode, 200);
    assert.deepEqual(
      (await restored.inject("/api/assets/" + b.id)).json().inputs,
      [a.id],
    );
  } finally {
    await restored.close();
  }
  const db = database(copy);
  try {
    assert.equal(
      db.one("SELECT id FROM search WHERE search MATCH 'redwood'").id,
      a.id,
    );
  } finally {
    db.db.close();
  }
});
