# Architecture

Vectoria is a Win11 desktop app built on Tauri 2 (Rust core + WebView2
UI). The frontend is SolidJS + TypeScript; the heavy lifting (image
decode, palette, segmentation, vectorization, export) lives in Rust
behind typed Tauri commands.

## High-level shape

```
┌──────────────────────────────────────────────────────────────┐
│                         Frontend                             │
│  SolidJS + TypeScript  (Vite-built static bundle)            │
│  - components/  pages/  stores/  lib/  theme/  i18n/         │
│  - paper.js for the Vector Editor canvas (Phase 4)           │
│  - WebGL2 / OffscreenCanvas for the Bitmap canvas (Phase 1+) │
└──────────────────┬───────────────────────────────────────────┘
                   │  invoke / event (typed via lib/ipc.ts)
┌──────────────────▼───────────────────────────────────────────┐
│                      Tauri runtime                           │
│  - command handler registry                                  │
│  - plugins: fs, dialog, clipboard-manager, window-state      │
└──────────────────┬───────────────────────────────────────────┘
                   │
┌──────────────────▼───────────────────────────────────────────┐
│                       Rust core                              │
│  src-tauri/src/core/                                         │
│  - image/   decode + denoise + resize                        │
│  - palette/ k-means in Lab + lock + ase/gpl/csv import       │
│  - segmentation/ region growing + AA rejection + RLE         │
│  - tracing/ vtracer wrap + Schneider Bezier fit + RDP        │
│  - vector/  SVG model + layers + boolean ops                 │
│  - project/ .vmproj zip read/write + migrations              │
│  - export/  writers (svg, eps, pdf, png, dxf, emf, ai)       │
└──────────────────────────────────────────────────────────────┘
```

## IPC contract

All commands are typed in `src/lib/ipc.ts`. Every command name is a
constant in that file — frontend code never types `"probe_image"` as
a string elsewhere.

For long-running tasks (vectorization, segmentation, export), commands
emit Tauri events on a dedicated channel:

| Event                             | Payload                                |
|-----------------------------------|----------------------------------------|
| `task:started`                    | `{ taskId, kind }`                     |
| `task:progress`                   | `{ taskId, percent, stage }`           |
| `task:completed`                  | `{ taskId, kind, result }`             |
| `task:cancelled`                  | `{ taskId }`                           |
| `task:failed`                     | `{ taskId, errorKind, message }`       |

Cancellation: command-side captures a `CancellationToken` registered
with `taskId`; a `cancel_task` command sets the flag, the worker
checks it between stages.

The vmde.exe Q_OBJECT signal layout that matches this is:

```
taskStartedNotification(QString)        ↔ event "task:started"
taskProgressNotification(int)           ↔ event "task:progress"
completedTask(ThreadTaskType, …)        ↔ event "task:completed"
cancelledTask(ThreadTaskType)           ↔ event "task:cancelled"
failedTask(ThreadTaskType, VmResultCode)↔ event "task:failed"
cancelTask()                            ↔ command "cancel_task"
```

`ThreadTaskType` enum mirror is in `src-tauri/src/core/tasks.rs`
(when added — Phase 1).

## State

Frontend state is split by concern into Solid stores:

| Store            | Holds                                                |
|------------------|------------------------------------------------------|
| `uiStore`        | current page, theme mode, panel visibility           |
| `projectStore`   | open project (image path, palette, layers, vector)   |
| `settingsStore`  | persistent user preferences (mirrored to disk)       |
| `historyStore`   | per-area undo/redo stacks                            |

Settings persist to `%APPDATA%\Vectoria\settings.json` via
`tauri-plugin-fs`. Project state lives in memory unless the user
saves to a `.vmproj` file (see `PROJECT_FORMAT.md`).

## Theming

`html[data-theme="dark"]` flips a CSS variable set defined in
`src/styles/globals.css`. `applyTheme.ts` watches the OS preference
when the user picks `auto`. Mica is best-effort; failure is silent.

## Build flow

1. `pnpm dev` runs Vite alone (frontend only, useful for UI iteration).
2. `pnpm tauri:dev` runs Vite + spawns the Tauri shell. Hot reload
   covers the frontend; Rust changes need a full rebuild.
3. `pnpm tauri:build` produces `Vectoria-Setup-x.y.z.exe` (NSIS) under
   `src-tauri/target/release/bundle/nsis/`.

## Status — phase tracking

See `DECISIONS.md` for what is shipped vs. stubbed at any given moment.
Read `KEYBOARD_SHORTCUTS.md` for the shortcut registry once Phase 1
lands the global shortcut layer.
