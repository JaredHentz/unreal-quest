# Art library

## Requested workflow

Build a local browser tool under `Tools/ArtLibrary`. Agents import and query images by subject. AI reviewers flag weak references for removal or score their usefulness for recreating the subject in Unreal from 1 to 5. A human makes the final decision. The browser needs reference and concept views, a searchable table with previews, individual and bulk editing, and approval and rejection controls. Remote hosting is deferred.

## Final logical schema

The five agreed decisions are hierarchical subjects with independent tags, reference authenticity classification, retention of rejected images until explicit purge with hash retention afterward, separate AI scoring criteria for references and concepts, and manual collections.

| Entity | Fields and rules |
| --- | --- |
| Asset | UUID, kind (reference or concept), unique SHA-256 hash, unique relative file path, original filename, format, width, height, byte count, title, description, notes, created and updated times |
| Subject | ID, optional parent subject ID, normalized name unique among siblings including roots, display name, description. Prevent cycles. Search includes descendants. |
| Asset subject | Unique pair of asset ID and subject ID. Require at least one subject at import. |
| Tag | ID, unique normalized name, display name. Tags apply across subject branches. |
| Asset tag | Unique pair of asset ID and tag ID |
| Collection | ID, name, description |
| Collection member | Unique pair of collection ID and asset ID. Manual membership can span both kinds and is independent of approval. |
| Reference details | Asset ID, authenticity class (original game, remake, fan art, real-world photography, AI-generated inspiration or unknown). Classify what the image depicts independently of its source and score. |
| Source | ID, asset ID, source type, URL or origin description, creator, client or version, location, viewing direction, capture date, rights and attribution. Preserve multiple sources for identical files. Default rights to unknown. |
| Concept details | Asset ID, art direction, stage, prompt, generator, model, seed and settings when available. Keep direction and stage independent of approval. |
| Concept input | Unique pair of concept ID and input asset ID. Link references and earlier concepts to each generated result. Prevent cycles. |
| AI review | ID, asset ID, reviewer or model, time, rubric (reference or concept), recommendation (keep or flag for removal), score (integer 1–5 for keep, empty for flag), rationale, target style if known |
| Human decision | ID, asset ID, reviewer, time, decision (approved, rejected or reopened), optional reason |
| Purge record | Unique SHA-256 hash, asset ID, purge time. Check before downloading when a hash is available and before importing otherwise. |

Use the details record matching the asset kind. For references, score usefulness for recreating the subject in Unreal, including rare information visible in low-resolution images. For concepts, assess visual consistency, prompt adherence and suitability for Unreal production. Scores range from marginal (1) through useful (3) to exceptional (5).

## Workflow and storage defaults

Keep review and decision history. Show the latest of each independently, using time and ID to break ties. No AI review means unreviewed. No human decision or a reopened decision means pending. An AI review never changes a human decision. Flags and rejections retain the file. Agent searches default to human-approved assets, with explicit filters for review work.

Use one flat folder per kind, `References/Library/` and `ConceptArt/Library/`. Generate filenames from content hashes. Leave existing files in place. Reimporting identical bytes returns the existing ID and allows new sources and subjects without resetting reviews. Report conflicting kinds for human resolution.

Protect IDs, file facts, timestamps and review history. Edit descriptive metadata and relationships. Bulk changes affect only explicitly selected fields, with separate add, remove and replace operations for subjects. Record a separate decision for every asset in a bulk decision.

An explicit purge removes a rejected image file and its previews. Preserve its ID, hash, review history and provenance links, mark the file unavailable and exclude it from normal results. Check purge records before handling ordinary duplicates. Never silently reimport purged images.

## Agreed frontend

Use React, TypeScript, Vite, TanStack Table, Tailwind CSS, shadcn/ui and Lucide. Serve the built frontend and API from one origin.

- Support keyboard navigation, approval and rejection.
- Allow adjustable thumbnail sizes and table density.
- Provide a full-resolution preview with zoom and pan.
- Show a bulk action toolbar when assets are selected.
- Persist column widths, visible columns and thumbnail size.
- Offer a gallery view alongside the table.
- Load thumbnails lazily.

Keep the thumbnail table, gallery, preview inspector and bulk toolbar synchronized by asset ID. Page results through the backend. Show the total selection count across pages and clear selection when switching libraries or changing filters.

## Agreed backend and database

Run one local Node.js service using TypeScript and [Fastify](https://fastify.dev/docs/latest/Reference/TypeScript/). Serve the compiled frontend and expose a REST API documented with [OpenAPI](https://github.com/fastify/fastify-swagger). Agents and the browser use the same import, search and review rules. Separate AI review submissions from human decisions. Return asset IDs, relative paths and media URLs for approved search results.

Store metadata in SQLite via node:sqlite with versioned SQL migrations, foreign keys, recursive subject queries and FTS5 for text search. Keep the database local to the server. Use [write-ahead logging](https://www.sqlite.org/wal.html) and short write transactions. SQLite allows one writer at a time. Process images outside transactions and use [Sharp](https://sharp.pixelplumbing.com/) for regenerable thumbnails. Back up the database and both original image folders together.

Use pnpm and shared TypeScript types. Keep routes, services and database access separate. Use direct SQL. The REST API covers asset search, metadata, originals, thumbnails, imports, hash checks, individual and bulk edits, AI reviews, human decisions, subjects and collections.

Keep the application under `Tools/ArtLibrary/`. The Windows launcher `Start-ArtLibrary.cmd` starts the service on loopback and opens the browser. Keep SQLite, sidecars, thumbnails and unmanaged copies local. Version the JSON catalog and use Git LFS for managed originals in the private repository.

Remote hosting and MCP integration are deferred. Remote hosting can keep this API and local server storage. Reconsider PostgreSQL if sustained concurrent writes cause delays or multiple servers need to write to the same database.

## Agreed functional requirements

- Seed directions A through F and provide subject, tag and collection management. Curators control tag merges and deletion.
- Provide a dark desktop workspace with collapsible navigation and resizable panels. Dedicated review mode supports filtered queues, keyboard controls, preloading the next image and editing in place.
- Single approvals always take one action. Remember a checkbox to bypass optional rejection categories and notes, enabled by default. Always confirm permanent purge.
- Back up metadata daily while running, retaining 14 daily backups. Allow manual backups, JSON export and full export including originals.

- Allow browser drag-and-drop and multi-file uploads with shared metadata, plus agent API imports. Copy originals and leave source files untouched. Skip automatic folder scanning.
- Start with an empty library and editable starter subjects from the Greater Faydark checklist. Allow agents to assign existing subjects and create tags. Reserve changes to the subject hierarchy for the human curator.
- External agents handle discovery, generation and scoring. Expose queues and accept their results through the API. Do not call a model automatically on import.
- Prioritize AI-reviewed pending assets in the human queue. Allow early human decisions, show flagged assets separately and allow explicit overrides. Advance after individual decisions, support undo through history and confirm bulk decisions.
- Treat concept approval as permission to use the image in future work. Keep selection of a final art direction separate.

## Checks and open decisions

The reference checklist calls for source, location, viewing direction and rights. The existing concept scaffold contains six directions and separate refinement and approval folders. The project has no selected style. The flat folders apply to new library imports only. Git ignores cover unmanaged imports, dependencies, build output, database and cache.

The Codex environment provides Node.js 24.22.3 and pnpm 11.25.0. An in-memory check with its bundled SQLite 3.54.1 returned Greater Faydark, Wizard Spires and Runes while excluding an unrelated root. FTS5 matched "spire" in "North Spire". The Windows launcher can find the bundled runtime when Node is absent from PATH.

## Implementation checks

All ten workflow decisions are agreed. The [app and operating guide](../../../Tools/ArtLibrary/README.md) are in place. The Windows launcher served an empty production library on loopback with the normal user PATH. The build passed. Isolated tests covered import, FTS, subject recursion, decision independence, duplicate handling, bulk rollback, lineage, exports, reopening a backup, reclassification, tag merging, purge and hash blocking.

Browser checks used three disposable swatches. Single-key rejection advanced immediately, undo restored the item, approval advanced, disabling the bypass opened the reason form and the preference persisted after reload. Verified the live empty table and import controls. No project art was imported or approved. A simulated retention test kept 14 daily backups plus the manual backup. Restoring a full ZIP to a clean temporary folder recovered metadata, byte-identical original content and a regenerated thumbnail. The application trusts local clients to respect the human and agent roles.


## Private catalog recovery

The private repository stores managed originals by SHA-256 and one JSON file per asset UUID. Version 1 of the manifest records the database schema version, sequence counters and checksums for the terms and asset files. Source records, tags, subject and collection links, input relationships, purge markers and both review streams retain their IDs. Search and thumbnails are derived locally. See the [recovery workflow](../../../Tools/ArtLibrary/README.md#private-catalog).

The catalog test covers damaged originals, metadata checksum failures, existing database protection, concept inputs, review history, search and thumbnail regeneration. The initial export contains 66 managed references. Keep third-party media and history private. Account-wide LFS usage remains unverified.
