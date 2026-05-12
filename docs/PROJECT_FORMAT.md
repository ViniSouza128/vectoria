# `.vmproj` project format

Vectoria projects are stored as **ZIP** containers (uncompressed for
small entries, deflate for the bitmap and SVG). The container has a
flat layout — no nested folders except `edits/` and `migrations/`.

## Layout (schema v1)

| Path                       | Mandatory | Description                                |
|----------------------------|-----------|--------------------------------------------|
| `manifest.json`            | yes       | Schema version, IDs, app version           |
| `source.png`               | yes       | Source bitmap, untouched original          |
| `palette.json`             | no        | Quantized palette (with locks)             |
| `segmentation.bin`         | no        | Region map, RLE-encoded                    |
| `vector.svg`               | no        | Canonical vector form (re-renderable)      |
| `layers.json`              | no        | Layer metadata, draw order, blend, opacity |
| `edits/segmentation.json`  | no        | Undo log for Edit Segmentation             |
| `edits/vector.json`        | no        | Undo log for Vector Editor                 |
| `settings.json`            | no        | Per-project settings overrides             |
| `thumbnail.png`            | yes       | 256×256 preview (used by Recent Files)     |

Mandatory entries are validated on load. The rest are progressive: a
project mid-pipeline (e.g. only palette computed) just omits the later
entries.

## `manifest.json`

```json
{
  "schema": 1,
  "id": "01HFCAB6Y3PQRG4ZZ8K2XCKMVN",
  "name": "untitled",
  "createdAt": "2026-05-10T17:30:00Z",
  "modifiedAt": "2026-05-10T17:34:12Z",
  "appVersion": "0.1.0",
  "source": {
    "filename": "logo.png",
    "width": 1024,
    "height": 768,
    "format": "png"
  }
}
```

## Migrations

Each schema bump lives in `src-tauri/src/core/project/migrate/vN_to_vN1.rs`
and is invoked from `load.rs` after `manifest.json` is parsed. Migrations
must be **idempotent** so partial failures don't leave junk on disk.

## Why ZIP

- Single-file user experience (drag-and-drop friendly)
- Streaming-readable (we can show the thumbnail before unzipping the
  whole project)
- Portable (no dependency on a database engine)
- Size: a 4096² project with palette + segmentation + SVG runs ~5–25 MB
  depending on path complexity

## What's NOT in `.vmproj`

- Window position / app theme — those are global, in
  `%APPDATA%\Vectoria\settings.json`.
- Recent Files cache — also global.
- Undo / redo of the current session that haven't been "committed"
  to the manifest. (Save commits the current undo stacks into
  `edits/*.json`.)
