# Art Library

Double-click **Start-ArtLibrary.cmd** to open [Art Library](http://127.0.0.1:3100). A second launch opens the running instance. When started in a console, keep the window open and use Ctrl+C to stop. For a background session, identify the Node process listening on 127.0.0.1 port 3100 in Resource Monitor and stop that process after exports and imports have finished.

The app binds only to loopback. There is no authentication. Human-only operations are a workflow agreement for trusted local clients. Do not expose this port to a network. Agent discovery, scoring and generation run separately.

## First session

1. Choose References or Concept art. Drag images into the page or select Import. Choose at least one subject. Enter shared source details for references or the prompt, generator, input asset UUIDs and direction for concepts. Use the review inspector to copy UUIDs. The app copies originals, leaving incoming files untouched.
2. Use Organize library to add subjects and collections or merge duplicate tags. A parent subject filter includes its descendants. Search matches prefixes in filenames, descriptive text and source details. Use Filters for tags, scores and classification.
3. Open Pending and choose Review. AI-reviewed items come first by default. Click an image to start there. Select rows to limit review or edits to those IDs. The header checkbox selects one page. Selections survive page changes and clear when filters, sorting or libraries change.
4. Press A to approve, R to reject, S to skip, U to undo the last decision, or the left arrow for the previous image. Escape closes the dialog. Use the wheel to zoom, drag to pan and double-click to fit. Clear **Skip rejection reasons** in review or Settings to display optional reasons and notes. The preference persists per browser. Single approvals are always immediate. Bulk decisions always require confirmation.
5. Reopen an asset to return it to pending. A confirmed change of asset type moves the managed file and resets review status while retaining history. No review selects a production art direction. Only the rejected asset inspector offers permanent purge. Purge keeps metadata and blocks the same hash from reimport.
6. Display controls column visibility, image size and spacing. Drag column edges or panel dividers to resize them. Settings contains backup and export actions.

Supported uploads include JPEG, PNG, WebP, GIF and AVIF, up to 100 MB and 120 million pixels per file. Thumbnails use a still frame. The app detects identical bytes, not visually similar images. New links and sources merge on a match. Use Edit to correct existing fields. Bulk edits apply touched fields only. Set add, remove or replace explicitly for relationships. Bulk sources append.

## Agent API

Use [OpenAPI](http://127.0.0.1:3100/api/openapi.json) and the REST API. Never write directly to SQLite or managed file paths. Agents can create tags through imports and assign existing subjects. Only a human curator should alter the subject tree, merge or remove tags, make decisions, change asset type or purge files. Preserve prompts, provenance and rights. Never treat an AI score as human approval.

- GET /api/terms returns terms and art directions. Use string IDs for subjects and collections, names for tags.
- GET /api/assets?kind=reference&subject=2&minScore=4 returns approved assets only by default. Resolve IDs from the terms list first. Use limit and offset for pagination. GET /api/assets/{id} provides the full record, media URLs and history.
- GET /api/assets?status=pending&recommendation=unreviewed finds work for AI reviewers. GET /api/hashes/{sha256} returns a matching ID and purge time if known.
- POST /api/assets takes multipart form data with a metadata JSON text field and one file. Use one request per image. The following example uses Node.js 24 in module mode with a local image and an existing subject ID.
  
```js
import { readFile } from "node:fs/promises"
const base = "http://127.0.0.1:3100/api"
const form = new FormData()
form.append("metadata", JSON.stringify({
  kind: "reference", subjects: ["2"], tags: ["stonework"],
  sources: [{ origin: "Personal capture", rights: "Unknown" }]
}))
form.append("file", new Blob([await readFile("capture.png")]), "capture.png")
const response = await fetch(base + "/assets", { method: "POST", body: form })
if (!response.ok) throw Error(await response.text())
console.log(await response.json())
```

- POST /api/assets/{id}/reviews accepts JSON such as `{"reviewer":"model-name","recommendation":"keep","score":4,"rationale":"Clear base detail"}`. Use `flag` without a score for removal candidates. Optional targetStyle records the intended direction.
- PATCH /api/assets/{id} accepts changed metadata fields. PATCH /api/assets/bulk accepts `{"ids":["uuid"],"changes":{"tags":["stone"],"tagsMode":"add"}}`. API relationship edits default to replacement. Use explicit modes.

## Private catalog

On a new computer, install Git LFS, Node.js 24 and pnpm 11. Run `git lfs install`, clone the private repository and run `git lfs pull` from the checkout. Launch **Start-ArtLibrary.cmd**. With no local database, the app verifies the catalog and originals, restores SQLite and rebuilds search before serving requests. Thumbnails regenerate on demand. Missing or damaged originals stop restoration. Correct the files and retry.

From `Tools/ArtLibrary`, use these commands with dependencies installed.

| Command | Purpose |
| --- | --- |
| `pnpm catalog export` | Same as **Settings → Export catalog**. Write changed JSON files after reviewing or importing assets. |
| `pnpm catalog verify` | Compare the catalog to local SQLite and check SHA-256 hashes of all unpurged originals. |
| `pnpm catalog restore` | Restore explicitly before first launch. Requires an absent database and no SQLite sidecars. |

Export before committing. Review the catalog diff for personal information, check the managed paths in the asset records and commit the catalog and corresponding LFS files together. Keep incoming copies, caches, backups and SQLite local. A purge does not remove historical versions from Git. Keep the repository private.

Pulling a changed catalog never merges it into an existing database. Before switching machines, export and commit your changes. If local and incoming edits diverge, preserve a Full ZIP and reconcile them before exporting again. For recovery, use a fresh checkout to protect the current library.

## Backup and recovery

Daily SQLite snapshots run at startup and at UTC day changes while running. The latest 14 daily snapshots and all manual snapshots live in data/backups. Database backups contain metadata only. Use Full ZIP to include the originals and a database snapshot, and keep a separate copy off the machine. Avoid changing the library during a full export. JSON is for inspection and external tools.

To recover, stop the app and preserve the existing data directory and both image libraries separately. Extract a full export into a clean project copy, matching the paths in the ZIP. For metadata-only recovery, put the chosen snapshot at Tools/ArtLibrary/data/library.sqlite in a fresh data directory and supply matching originals. Never mix old WAL files with a restored database. Launch and verify asset counts and previews. Thumbnails regenerate on request. A snapshot cannot restore an image purged after the last full export without its original file.

## Development

Use Node.js 24 and pnpm 11. The launcher looks for Node on PATH and falls back to the installed Codex primary runtime on Windows. A fresh checkout requires pnpm on PATH for installation and build. In this directory run `pnpm install --frozen-lockfile`, `pnpm run build`, `pnpm test` and `pnpm start`. Rebuild after frontend edits. Restart after backend edits. The optional `node tests/preview.ts` starts a disposable library on port 3101 for manual checks.

See the [project design](../../Documentation/Engineering/AssetPipeline/ArtLibrary.md) for decisions and deferred work.
