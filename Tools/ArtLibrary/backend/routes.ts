import Fastify from "fastify";
import multipart from "@fastify/multipart";
import swagger from "@fastify/swagger";
import files from "@fastify/static";
import { database, check } from "./database.ts";
import { exportCatalog, restoreOnFirstLaunch } from "./catalog.ts";
import { library } from "./library.ts";
import { join } from "node:path";
import {
  writeFileSync,
  createReadStream,
  existsSync,
  rmSync,
  readdirSync,
  renameSync,
} from "node:fs";
import { ZipFile } from "yazl";
import sharp from "sharp";
import { directions, groups, common, concept } from "../shared/model.ts";
export async function app(root: string) {
  const server = Fastify({ bodyLimit: 8 * 1024 * 1024 });
  restoreOnFirstLaunch(root);
  const store = database(root);
  const { db, all, one, run, cache, data, transaction } = store;
  const { query, term, event, edit, ingest, detail, current } = library(store);
  const folder = join(data, "backups");
  function snapshot(path: string) {
    const tmp = path + ".tmp";
    rmSync(tmp, { force: true });
    run("VACUUM INTO ?", tmp);
    renameSync(tmp, path);
  }
  function daily() {
    const path = join(
      folder,
      "daily-" + new Date().toISOString().slice(0, 10) + ".sqlite",
    );
    if (!existsSync(path)) snapshot(path);
    for (const f of readdirSync(folder)
      .filter((f) => /^daily-\d{4}-\d\d-\d\d\.sqlite$/.test(f))
      .sort()
      .slice(0, -14))
      rmSync(join(folder, f));
  }
  daily();
  const timer = setInterval(() => {
    try {
      daily();
    } catch (e) {
      console.error(e);
    }
  }, 60000).unref();
  server.addHook("onClose", async () => {
    clearInterval(timer);
    db.close();
  });
  await server.register(swagger, {
    openapi: { info: { title: "Art Library", version: "1.0.0" } },
  });
  await server.register(multipart, {
    limits: { files: 1, fileSize: 100 * 1024 * 1024 },
  });
  server.setErrorHandler((error: any, req, reply) => {
    const code =
      error.statusCode || (/constraint/i.test(error.message) ? 409 : 500);
    if (code === 500) console.error(error);
    reply.code(code).send({ error: error.message });
  });
  const text = { type: "string" };
  const list = { type: "array", items: text };
  const props = (keys: string[]) =>
    Object.fromEntries(keys.map((k) => [k, text]));
  const body = (properties: object) => ({
    schema: { body: { type: "object", properties } },
  });
  const editFields = {
    ...props([
      ...common,
      ...concept,
      "authenticity",
      "subjectsMode",
      "tagsMode",
      "collectionsMode",
    ]),
    subjects: list,
    tags: list,
    collections: list,
    inputs: list,
    sources: { type: "array", items: { type: "object" } },
  };
  const decision = {
    status: { type: "string", enum: ["pending", "approved", "rejected"] },
    reason: text,
    reviewer: text,
  };
  server.get("/api/openapi.json", async () => server.swagger());
  server.get("/api/terms", async () => ({
    terms: all("SELECT * FROM terms ORDER BY name COLLATE NOCASE"),
    directions,
  }));
  for (const g of groups)
    server.get("/api/" + g, async () =>
      all("SELECT * FROM terms WHERE category=?", g),
    );
  server.post(
    "/api/terms",
    body({
      category: text,
      name: text,
      description: text,
      id: { type: "integer" },
      parent: { type: ["integer", "null"] },
      merge: { type: "integer" },
      remove: { type: "boolean" },
    }),
    async (req: any) => transaction(() => term(req.body)),
  );
  server.get(
    "/api/hashes/:hash",
    async (req: any) =>
      one(
        "SELECT id,kind,purged FROM assets WHERE hash=?",
        req.params.hash,
      ) || { id: null },
  );
  server.get(
    "/api/assets",
    {
      schema: {
        description:
          "Defaults to human-approved. status=all includes review work. ids=true returns ordered UUIDs.",
        querystring: {
          type: "object",
          properties: {
            ...props(
              "kind q subject tag collection authenticity direction stage sort desc ids id".split(
                " ",
              ),
            ),
            status: { enum: ["all", "pending", "approved", "rejected"] },
            recommendation: { enum: ["unreviewed", "flag", "keep"] },
            minScore: { type: "integer", minimum: 1, maximum: 5 },
            limit: { type: "integer", minimum: 1 },
            offset: { type: "integer", minimum: 0 },
          },
        },
      },
    },
    async (req) => query(req.query as any),
  );
  server.post(
    "/api/assets",
    {
      schema: {
        description:
          "Multipart form. Send metadata as a JSON text field before file. Requires kind and subjects (string IDs).",
        consumes: ["multipart/form-data"],
      },
    },
    async (req) => {
      const part = await req.file();
      check(part, "Upload an image");
      const bytes = await part.toBuffer();
      const field = part.fields.metadata as any;
      let b;
      try {
        b = JSON.parse(field.value);
      } catch {
        check(false, "Send metadata JSON");
      }
      check(b && typeof b === "object", "Missing metadata");
      return ingest(bytes, part.filename, b);
    },
  );
  server.get("/api/assets/:id", async (req: any) =>
    detail(current(req.params.id)),
  );
  server.patch("/api/assets/:id", body(editFields), async (req: any) =>
    transaction(() => {
      edit(req.params.id, req.body);
      return detail(current(req.params.id));
    }),
  );
  server.patch(
    "/api/assets/bulk",
    body({
      ids: list,
      changes: { type: "object", properties: editFields },
      decision: { type: "object", properties: decision },
      confirm: { type: "boolean" },
    }),
    async (req: any) =>
      transaction(() => {
        const { ids, changes, decision, confirm } = req.body;
        check(
          ids?.length && (changes || (decision && confirm)),
          "Choose assets and confirm bulk decisions",
        );
        if (decision) check(confirm, "Confirm decision");
        for (const id of new Set<string>(ids)) {
          if (changes) edit(id, changes);
          if (decision) event(id, decision, false);
        }
        return { count: ids.length };
      }),
  );
  for (const action of ["reviews", "decisions"]) {
    const ai = action === "reviews";
    server.post(
      "/api/assets/:id/" + action,
      body(
        ai
          ? {
              reviewer: text,
              targetStyle: text,
              rationale: text,
              recommendation: { type: "string", enum: ["keep", "flag"] },
              score: { type: "integer", minimum: 1, maximum: 5 },
            }
          : decision,
      ),
      async (req: any) =>
        transaction(() => {
          event(req.params.id, req.body, ai);
          return detail(current(req.params.id));
        }),
    );
  }
  server.post(
    "/api/assets/:id/reclassify",
    body({ kind: text, confirm: { type: "boolean" } }),
    async (req: any) => {
      const a = current(req.params.id),
        kind = req.body.kind;
      check(
        req.body.confirm &&
          ["reference", "concept"].includes(kind) &&
          kind !== a.kind,
        "Confirm a new asset type",
      );
      const path =
        (kind === "reference" ? "References" : "ConceptArt") +
        "/Library/" +
        a.path.split("/").pop();
      const from = join(root, a.path),
        to = join(root, path);
      check(!existsSync(to), "Destination already exists");
      renameSync(from, to);
      try {
        return transaction(() => {
          const meta = JSON.parse(a.meta);
          meta.stage ??= "Exploration";
          meta.authenticity ??= "Unknown";
          run(
            "UPDATE assets SET kind=?,path=?,meta=? WHERE id=?",
            kind,
            path,
            JSON.stringify(meta),
            a.id,
          );
          event(
            a.id,
            { status: "pending", reason: "Reclassified as " + kind },
            false,
          );
          run(
            "INSERT INTO events(asset,stream,reviewer,time,value,reason,rubric) VALUES(?,'ai','System',?,'unreviewed','Asset type changed',?)",
            a.id,
            new Date().toISOString(),
            kind,
          );
          return detail(current(a.id));
        });
      } catch (e) {
        renameSync(to, from);
        throw e;
      }
    },
  );
  server.post(
    "/api/assets/:id/purge",
    body({ confirm: { type: "boolean" } }),
    async (req: any) => {
      const a = current(req.params.id);
      check(
        req.body.confirm && a.status === "rejected",
        "Only confirmed rejected files can be purged",
      );
      rmSync(join(cache, a.hash + ".webp"), { force: true });
      rmSync(join(root, a.path), { force: true });
      run(
        "UPDATE assets SET purged=? WHERE id=?",
        new Date().toISOString(),
        a.id,
      );
      return { id: a.id };
    },
  );
  server.get("/api/assets/:id/file", async (req: any, reply) => {
    const a = current(req.params.id);
    return reply
      .type("image/" + a.path.split(".").pop())
      .send(createReadStream(join(root, a.path)));
  });
  server.get("/api/assets/:id/thumbnail", async (req: any, reply) => {
    const a = current(req.params.id),
      path = join(cache, a.hash + ".webp");
    if (!existsSync(path)) {
      const bytes = await sharp(join(root, a.path))
        .rotate()
        .resize(480, 480, { fit: "inside", withoutEnlargement: true })
        .webp()
        .toBuffer();
      current(a.id);

      writeFileSync(path, bytes);
    }
    return reply.type("image/webp").send(createReadStream(path));
  });
  server.post("/api/catalog/export", async () => exportCatalog(root));
  server.post("/api/backup", async () => {
    const name = "manual-" + Date.now() + ".sqlite";
    snapshot(join(folder, name));
    return { name };
  });
  server.get("/api/export", async (req: any, reply) => {
    const rows = all("SELECT * FROM assets");
    const json = Buffer.from(
      JSON.stringify(
        {
          terms: all("SELECT * FROM terms"),
          directions,
          assets: rows.map((a) =>
            detail(a.purged ? { ...a, status: "purged" } : current(a.id)),
          ),
        },
        null,
        2,
      ),
    );
    if (req.query.full !== "true")
      return reply
        .header("Content-Disposition", "attachment; filename=library.json")
        .type("application/json")
        .send(json);
    const zip = new ZipFile(),
      path = join(data, "export-" + crypto.randomUUID() + ".sqlite");
    snapshot(path);
    zip.outputStream.once("close", () =>
      rmSync(path, { force: true, maxRetries: 2 }),
    );
    zip.on("error", (err) =>
      (zip.outputStream as import("node:stream").Readable).destroy(err),
    );
    zip.addBuffer(json, "library.json");
    zip.addFile(path, "Tools/ArtLibrary/data/library.sqlite");
    for (const a of rows)
      if (!a.purged)
        zip.addFile(join(root, a.path), a.path, { compress: false });
    zip.end();
    return reply
      .header("Content-Disposition", "attachment; filename=art-library.zip")
      .type("application/zip")
      .send(zip.outputStream);
  });
  const dist = join(import.meta.dirname, "../dist");
  if (existsSync(dist)) await server.register(files, { root: dist });
  return server;
}
