import { createStore } from "solid-js/store";

/**
 * Batch Processing queue state. Mirrors the Rust `BatchSettings` +
 * the per-file `FileResult` shape so the frontend can render rows
 * while the IPC stream of `batch:file-progress` / `batch:file-done`
 * / `batch:file-failed` flows in.
 *
 * One job in flight at a time — `activeJobId` is set after
 * `start_batch` resolves and cleared when `batch:completed` fires.
 */

export type FileStatus = "queued" | "processing" | "done" | "failed";

export interface BatchFileRecord {
  /** Absolute path (the IPC uses paths as identity keys). */
  path: string;
  /** Basename with extension. */
  name: string;
  status: FileStatus;
  /** 0–100. Filled by `batch:file-progress` events. */
  percent: number;
  /** Latest stage label from the Rust runner. */
  stage: string;
  /** Resolved on success; absolute path of the written file. */
  output: string | null;
  bytesWritten: number;
  error: string | null;
  elapsedMs: number;
}

export type BatchFormat =
  | "svg"
  | "eps"
  | "pdf"
  | "ai"
  | "emf"
  | "dxf"
  | "png"
  | "jpg"
  | "tiff"
  | "webp";

export interface BatchSettings {
  paletteK: number;
  paletteSensitivity: "low" | "medium" | "high";
  minPixels: number;
  aaRejection: "none" | "moderate" | "aggressive";
  smoothing: {
    smoothness: number;
    numNodes: number;
    detectCorners: boolean;
    useAa: boolean;
  };
  format: BatchFormat;
  rasterWidth: number | null;
  rasterHeight: number | null;
  jpgQuality: number | null;
  threads: number;
}

export interface BatchOutput {
  folder: string | null;
  filenameTemplate: string;
}

export const DEFAULT_BATCH_SETTINGS: BatchSettings = {
  paletteK: 8,
  paletteSensitivity: "medium",
  minPixels: 32,
  aaRejection: "moderate",
  smoothing: {
    smoothness: 6,
    numNodes: 2,
    detectCorners: true,
    useAa: true,
  },
  format: "svg",
  rasterWidth: null,
  rasterHeight: null,
  jpgQuality: 85,
  threads: 0,
};

export const DEFAULT_BATCH_OUTPUT: BatchOutput = {
  folder: null,
  filenameTemplate: "{name_no_ext}.{format}",
};

interface BatchState {
  files: BatchFileRecord[];
  settings: BatchSettings;
  output: BatchOutput;
  activeJobId: string | null;
  /** True while a job has at least one in-flight file. */
  running: boolean;
  /** Set after the user clicks Pause; the Rust runner does not
   *  natively pause, but newly-dispatched files are throttled — the
   *  UI prevents `start_batch` until the user clicks Resume. */
  paused: boolean;
}

const [batchStore, setBatchStore] = createStore<BatchState>({
  files: [],
  settings: structuredClone(DEFAULT_BATCH_SETTINGS),
  output: structuredClone(DEFAULT_BATCH_OUTPUT),
  activeJobId: null,
  running: false,
  paused: false,
});

export { batchStore, setBatchStore };

export function addFiles(paths: string[]): void {
  const existing = new Set(batchStore.files.map((f) => f.path));
  const incoming: BatchFileRecord[] = [];
  for (const p of paths) {
    if (existing.has(p)) continue;
    incoming.push({
      path: p,
      name: basename(p),
      status: "queued",
      percent: 0,
      stage: "",
      output: null,
      bytesWritten: 0,
      error: null,
      elapsedMs: 0,
    });
  }
  if (incoming.length === 0) return;
  setBatchStore("files", (list) => [...list, ...incoming]);
}

export function removeFile(path: string): void {
  setBatchStore("files", (list) => list.filter((f) => f.path !== path));
}

export function resetForRetry(path: string): void {
  setBatchStore("files", (list) =>
    list.map((f) =>
      f.path === path
        ? { ...f, status: "queued", percent: 0, stage: "", error: null }
        : f,
    ),
  );
}

export function clearAll(): void {
  setBatchStore("files", []);
  setBatchStore("activeJobId", null);
  setBatchStore("running", false);
  setBatchStore("paused", false);
}

/** Counters surfaced by the top bar — kept as a function so the
 *  caller can scope reactivity. */
export function counts(): { total: number; queued: number; done: number; failed: number; processing: number } {
  let queued = 0;
  let done = 0;
  let failed = 0;
  let processing = 0;
  for (const f of batchStore.files) {
    if (f.status === "queued") queued++;
    else if (f.status === "done") done++;
    else if (f.status === "failed") failed++;
    else if (f.status === "processing") processing++;
  }
  return { total: batchStore.files.length, queued, done, failed, processing };
}

// ─────────────────────────────────────────────────────────────────────────────
// Event-handler updates — called from the BatchProcessing page's
// `listen()` wiring as Rust emits each event.
// ─────────────────────────────────────────────────────────────────────────────

export function applyProgress(path: string, percent: number, stage: string): void {
  setBatchStore("files", (list) =>
    list.map((f) =>
      f.path === path
        ? {
            ...f,
            status: percent >= 100 ? "processing" : "processing",
            percent: Math.min(100, Math.max(0, percent)),
            stage,
          }
        : f,
    ),
  );
}

export function applyFileDone(
  path: string,
  output: string | null,
  bytesWritten: number,
  elapsedMs: number,
): void {
  setBatchStore("files", (list) =>
    list.map((f) =>
      f.path === path
        ? {
            ...f,
            status: "done",
            percent: 100,
            stage: "Done",
            output,
            bytesWritten,
            elapsedMs,
            error: null,
          }
        : f,
    ),
  );
}

export function applyFileFailed(
  path: string,
  error: string,
  elapsedMs: number,
): void {
  setBatchStore("files", (list) =>
    list.map((f) =>
      f.path === path
        ? {
            ...f,
            status: "failed",
            stage: "Failed",
            error,
            elapsedMs,
          }
        : f,
    ),
  );
}

function basename(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(i + 1) : p;
}
