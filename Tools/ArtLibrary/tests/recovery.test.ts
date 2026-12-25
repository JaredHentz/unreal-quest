import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { app } from "../backend/routes.ts";
test(
  "daily retention and complete ZIP recovery on Windows",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), "art-recovery-"));
    const backups = join(root, "Tools/ArtLibrary/data/backups");
    mkdirSync(backups, { recursive: true });
    for (let i = 1; i <= 16; i++)
      writeFileSync(
        join(
          backups,
          "daily-2001-01-" + String(i).padStart(2, "0") + ".sqlite",
        ),
        "fixture",
      );
    writeFileSync(join(backups, "manual-1.sqlite"), "fixture");
    const source = await app(root);
    t.after(async () => {
      await source.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    });
    const names = readdirSync(backups);
    assert.equal(names.length, 15);
    assert.ok(names.includes("manual-1.sqlite"));
    assert.equal(names.sort()[0], "daily-2001-01-04.sqlite");
    const url = await source.listen({ host: "127.0.0.1", port: 0 });
    const bytes = await sharp({
      create: { width: 32, height: 24, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append(
      "metadata",
      JSON.stringify({
        kind: "concept",
        subjects: ["2"],
        prompt: "Recovery fixture",
      }),
    );
    form.append("file", new Blob([new Uint8Array(bytes)]), "blue.png");
    const asset = await (
      await fetch(url + "/api/assets", { method: "POST", body: form })
    ).json();
    const zip = await fetch(url + "/api/export?full=true");
    writeFileSync(
      join(root, "library.zip"),
      Buffer.from(await zip.arrayBuffer()),
    );
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('library.zip','restored')",
      ],
      { cwd: root, windowsHide: true },
    );
    const restored = await app(join(root, "restored"));
    try {
      const result = await restored.inject("/api/assets/" + asset.id);
      assert.equal(result.json().meta.prompt, "Recovery fixture");
      assert.deepEqual((await restored.inject(asset.file)).rawPayload, bytes);
      assert.equal((await restored.inject(asset.thumbnail)).statusCode, 200);
    } finally {
      await restored.close();
    }
  },
);

