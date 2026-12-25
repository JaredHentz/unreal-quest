import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import { app } from "../backend/routes.ts";
import { DatabaseSync } from "node:sqlite";
test("Isolated library lifecycle", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "art-test-"));
  const s = await app(root);
  t.after(async () => {
    await s.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const url = await s.listen({ port: 0, host: "127.0.0.1" });
  async function call(path: string, data?: any, status = 200, method = "POST") {
    const multi = data instanceof FormData;
    const r = await fetch(
      url + "/api/" + path,
      data === undefined
        ? {}
        : {
            method,
            body: multi ? data : JSON.stringify(data),
            headers: multi ? {} : { "Content-Type": "application/json" },
          },
    );
    const json = await r.json();
    assert.equal(
      r.status,
      status,
      path + " " + JSON.stringify(json).slice(0, 150),
    );
    return json;
  }
  const upload = async (background: string, meta = {}, status = 200) => {
    const form = new FormData();
    form.append(
      "metadata",
      JSON.stringify({
        kind: "reference",
        subjects: ["2"],
        title: "Ancient Spire",
        tags: ["stone"],
        ...meta,
      }),
    );
    const bytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background },
    })
      .png()
      .toBuffer();
    form.append("file", new Blob([new Uint8Array(bytes)]), "image.png");
    return call("assets", form, status);
  };
  await t.test("OpenAPI and starter data", async () => {
    assert.ok((await call("openapi.json")).paths["/api/assets"]);
    assert.equal((await call("terms")).directions.length, 6);
    await call(
      "terms",
      { category: "subjects", id: 1, parent: 4, name: "Bad" },
      400,
    );
  });
  const a = await upload("red"),
    b = await upload("green"),
    p = "assets/" + a.id;
  await t.test("agent defaults, FTS and descendant search", async () => {
    assert.equal((await call("assets")).total, 0);
    assert.equal((await call("assets?status=all&subject=1&q=spir")).total, 2);
    assert.equal((await call("assets?status=all&subject=Forest")).total, 0);
    await call(
      p + "/reviews",
      { reviewer: "AI", recommendation: "keep", score: 6, rationale: "bad" },
      400,
    );
    await call(p + "/reviews", {
      reviewer: "AI",
      recommendation: "keep",
      score: 4,
      rationale: "useful",
    });
    assert.equal((await call("assets")).total, 0);
    await call(p + "/decisions", { status: "approved" });
    assert.equal((await call("assets?minScore=4&tag=stone")).total, 1);
    await call(p + "/reviews", {
      reviewer: "AI",
      recommendation: "flag",
      rationale: "flagged",
    });
    assert.equal((await call(p)).status, "approved");
  });
  await t.test("deduplication and bulk rollback", async () => {
    const duplicate = await upload("red", {
      subjects: ["3"],
      sources: [{ origin: "test" }],
    });
    assert.equal(duplicate.id, a.id);
    assert.equal(duplicate.subjects.length, 2);
    assert.equal(duplicate.status, "approved");
    await call(
      "assets/bulk",
      {
        ids: [a.id, b.id],
        changes: { subjects: ["2"], subjectsMode: "remove" },
      },
      400,
      "PATCH",
    );
    assert.equal((await call(p)).subjects.length, 2);
    await call(
      "assets/bulk",
      { ids: [a.id, b.id], changes: { tags: ["test"], tagsMode: "add" } },
      200,
      "PATCH",
    );
    assert.equal((await call(p)).tags.length, 2);
    await call(
      "assets/bulk",
      { ids: [a.id, b.id], decision: { status: "approved" } },
      400,
      "PATCH",
    );
  });
  await t.test("lineage, media, exports and recovery", async () => {
    const c = await upload("blue", {
      kind: "concept",
      inputs: [a.id],
      prompt: "test",
    });
    await call("assets/" + c.id, { inputs: [c.id] }, 400, "PATCH");
    for (const endpoint of [
      p + "/file",
      p + "/thumbnail",
      "export?full=true",
    ]) {
      const r = await fetch(url + "/api/" + endpoint);
      assert.equal(r.status, 200);
      assert.ok((await r.arrayBuffer()).byteLength > 0);
    }
    assert.equal((await call("export")).assets.length, 3);
    const { name } = await call("backup", {});
    const copy = new DatabaseSync(
      join(root, "Tools/ArtLibrary/data/backups", name),
      { readOnly: true },
    );
    assert.equal(copy.prepare("select count(*) n from assets").get()?.n, 3);
    copy.close();
  });
  await t.test("reclassification and tag management", async () => {
    const moved = await call("assets/" + b.id + "/reclassify", {
      kind: "concept",
      confirm: true,
    });
    assert.equal(moved.status, "pending");
    assert.equal(moved.kind, "concept");
    assert.ok(existsSync(join(root, moved.path)));
    const tags = await call("tags");
    await call("terms", {
      category: "tags",
      id: tags[0].id,
      merge: tags[1].id,
      remove: true,
    });
    assert.equal((await call(p)).tags.length, 1);
  });
  await t.test("reject, reopen, purge and block reimport", async () => {
    await call(p + "/purge", { confirm: true }, 400);
    await call(p + "/decisions", { status: "rejected" });
    assert.ok(existsSync(join(root, a.path)));
    await call(p + "/decisions", { status: "pending" });
    await call(p + "/decisions", { status: "rejected" });
    await call(p + "/purge", { confirm: true });
    assert.ok(!existsSync(join(root, a.path)));
    assert.ok((await call("hashes/" + a.hash)).purged);
    await upload("red", {}, 400);
  });
});
