// Disposable library for manual UI tests. No production folders are used.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app } from "../backend/routes.ts";
import sharp from "sharp";
const server = await app(mkdtempSync(join(tmpdir(), "art-preview-")));
const url = await server.listen({ host: "127.0.0.1", port: 3101 });
for (const color of ["teal", "navy", "orange"]) {
  const form = new FormData();
  form.append(
    "metadata",
    JSON.stringify({
      kind: "reference",
      subjects: ["2"],
      title: "Test image · " + color,
      tags: ["fixture"],
    }),
  );
  const bytes = await sharp({
    create: { width: 500, height: 300, channels: 3, background: color },
  })
    .png()
    .toBuffer();
  form.append("file", new Blob([new Uint8Array(bytes)]), "fixture.png");
  const r = await fetch(url + "/api/assets", { method: "POST", body: form });
  if (!r.ok) throw Error(await r.text());
}
console.log(url);
