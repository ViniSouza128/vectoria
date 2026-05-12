import {
  For,
  Show,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  type Component,
} from "solid-js";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import {
  CheckCircle2,
  ChevronLeft,
  FolderOpen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  X,
  XCircle,
  Loader2,
} from "lucide-solid";
import { ipc } from "~/lib/ipc";
import { setUiStore } from "~/stores/uiStore";
import {
  addFiles,
  applyFileDone,
  applyFileFailed,
  applyProgress,
  batchStore,
  clearAll,
  counts,
  removeFile,
  resetForRetry,
  setBatchStore,
  type BatchFormat,
} from "~/stores/batchStore";

/**
 * Batch Processing page (E23). Renders the queue of `BatchFileRecord`s
 * with a top toolbar (counts + start/pause/cancel), a centre list
 * with per-row progress, and a bottom row with output folder +
 * filename template + format picker.
 *
 * `start_batch` lives in Rust; events flow back as
 * `batch:file-progress` (per-stage tick), `batch:file-done` /
 * `batch:file-failed` (per-file terminal), `batch:completed` (job
 * done). We subscribe on mount and unsubscribe on cleanup.
 */
export const BatchProcessingPage: Component = () => {
  const [busyStart, setBusyStart] = createSignal(false);
  const [err, setErr] = createSignal<string | null>(null);

  onMount(() => {
    let unlistens: Array<() => void> = [];
    const subscribe = async () => {
      const u1 = await listen<{
        jobId: string;
        source: string;
        percent: number;
        stage: string;
      }>("batch:file-progress", (ev) => {
        if (ev.payload.jobId !== batchStore.activeJobId) return;
        applyProgress(ev.payload.source, ev.payload.percent, ev.payload.stage);
      });
      const u2 = await listen<{
        jobId: string;
        source: string;
        output: string | null;
        bytesWritten: number;
        elapsedMs: number;
      }>("batch:file-done", (ev) => {
        if (ev.payload.jobId !== batchStore.activeJobId) return;
        applyFileDone(
          ev.payload.source,
          ev.payload.output,
          ev.payload.bytesWritten,
          ev.payload.elapsedMs,
        );
      });
      const u3 = await listen<{
        jobId: string;
        source: string;
        error: string;
        elapsedMs: number;
      }>("batch:file-failed", (ev) => {
        if (ev.payload.jobId !== batchStore.activeJobId) return;
        applyFileFailed(ev.payload.source, ev.payload.error, ev.payload.elapsedMs);
      });
      const u4 = await listen<{ jobId: string; cancelled: boolean }>(
        "batch:completed",
        (ev) => {
          if (ev.payload.jobId !== batchStore.activeJobId) return;
          setBatchStore("running", false);
          setBatchStore("paused", false);
          setBatchStore("activeJobId", null);
        },
      );
      unlistens = [u1, u2, u3, u4];
    };
    void subscribe();
    onCleanup(() => {
      for (const u of unlistens) u();
    });
  });

  const onAddFiles = async () => {
    try {
      const picked = await openDialog({
        multiple: true,
        filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "bmp", "gif", "tif", "tiff", "webp"] }],
      });
      if (Array.isArray(picked)) addFiles(picked);
      else if (typeof picked === "string") addFiles([picked]);
    } catch (e) {
      setErr(`add files: ${(e as { message?: string })?.message ?? e}`);
    }
  };

  const onPickFolder = async () => {
    try {
      const picked = await openDialog({ directory: true, multiple: false });
      if (typeof picked === "string") setBatchStore("output", "folder", picked);
    } catch (e) {
      setErr(`pick folder: ${(e as { message?: string })?.message ?? e}`);
    }
  };

  const onStart = async () => {
    if (busyStart() || batchStore.running) return;
    if (!batchStore.output.folder) {
      setErr("Pick an output folder first.");
      return;
    }
    if (batchStore.files.length === 0) {
      setErr("Add at least one file to the queue.");
      return;
    }
    setBusyStart(true);
    setErr(null);
    try {
      // Re-arm any files that were previously done/failed/cancelled so
      // a second run picks them up.
      setBatchStore("files", (list) =>
        list.map((f) => ({
          ...f,
          status: "queued",
          percent: 0,
          stage: "",
          error: null,
        })),
      );
      const out = await ipc.startBatch({
        files: batchStore.files.map((f) => f.path),
        settings: {
          paletteK: batchStore.settings.paletteK,
          paletteSensitivity: batchStore.settings.paletteSensitivity,
          minPixels: batchStore.settings.minPixels,
          aaRejection: batchStore.settings.aaRejection,
          smoothing: batchStore.settings.smoothing,
          format: batchStore.settings.format,
          rasterWidth: batchStore.settings.rasterWidth,
          rasterHeight: batchStore.settings.rasterHeight,
          jpgQuality: batchStore.settings.jpgQuality,
          threads: batchStore.settings.threads,
        },
        output: {
          folder: batchStore.output.folder!,
          filenameTemplate: batchStore.output.filenameTemplate,
        },
      });
      setBatchStore("activeJobId", out.jobId);
      setBatchStore("running", true);
      setBatchStore("paused", false);
    } catch (e) {
      setErr((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusyStart(false);
    }
  };

  const onCancel = async () => {
    const id = batchStore.activeJobId;
    if (!id) return;
    try {
      await ipc.cancelBatch(id);
    } catch (e) {
      setErr(`cancel: ${(e as { message?: string })?.message ?? e}`);
    }
  };

  const onRetry = (path: string) => {
    resetForRetry(path);
  };

  return (
    <div class="flex h-full min-h-0 flex-col">
      <TopBar busy={busyStart()} onAddFiles={onAddFiles} onStart={onStart} onCancel={onCancel} />
      <Show when={err()}>
        <div
          class="border-b px-4 py-1.5 text-[11px]"
          style={{
            "background-color": "color-mix(in srgb, var(--vm-danger) 10%, transparent)",
            "border-color": "var(--vm-danger)",
            color: "var(--vm-danger)",
          }}
        >
          {err()}
        </div>
      </Show>
      <div class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <Show when={batchStore.files.length === 0}>
          <div
            class="grid place-items-center rounded-md border-2 border-dashed py-10 text-sm"
            style={{ "border-color": "var(--vm-border)", color: "var(--vm-text-faint)" }}
          >
            Drop 2+ images on the Load Image page, or click "Add files" above.
          </div>
        </Show>
        <ul class="flex flex-col gap-1.5">
          <For each={batchStore.files}>
            {(f) => <Row file={f} onRemove={() => removeFile(f.path)} onRetry={() => onRetry(f.path)} />}
          </For>
        </ul>
      </div>
      <BottomBar onPickFolder={onPickFolder} />
      <footer
        class="flex items-center justify-between border-t px-4 py-2"
        style={{ "border-color": "var(--vm-border)" }}
      >
        <button
          type="button"
          onClick={() => setUiStore("currentPage", "load-image")}
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
        >
          <ChevronLeft size={14} />
          Back
        </button>
        <button
          type="button"
          onClick={clearAll}
          disabled={batchStore.running}
          class="h-8 cursor-pointer rounded-md border px-3 text-[12px] disabled:opacity-50"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
        >
          Clear queue
        </button>
      </footer>
    </div>
  );
};

const TopBar: Component<{
  busy: boolean;
  onAddFiles: () => void;
  onStart: () => void;
  onCancel: () => void;
}> = (props) => {
  const c = createMemo(() => counts());
  return (
    <header
      class="flex items-center gap-3 border-b px-4 py-2"
      style={{ "border-color": "var(--vm-border)" }}
    >
      <h1 class="text-sm font-semibold">Batch Processing</h1>
      <div class="mx-2 h-4 w-px" style={{ "background-color": "var(--vm-border)" }} />
      <span class="text-[11px] tabular-nums" style={{ color: "var(--vm-text-muted)" }}>
        {c().total} total · <span style={{ color: "var(--vm-success)" }}>{c().done} done</span>
        <Show when={c().failed > 0}>
          {" · "}<span style={{ color: "var(--vm-danger)" }}>{c().failed} failed</span>
        </Show>
        <Show when={c().processing > 0}>
          {" · "}<span style={{ color: "var(--vm-accent)" }}>{c().processing} running</span>
        </Show>
      </span>
      <div class="flex-1" />
      <button
        type="button"
        onClick={props.onAddFiles}
        class="flex h-7 cursor-pointer items-center gap-1.5 rounded border px-2 text-[11px]"
        style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
      >
        <Plus size={11} />
        Add files
      </button>
      <Show
        when={batchStore.running}
        fallback={
          <button
            type="button"
            onClick={props.onStart}
            disabled={props.busy || batchStore.files.length === 0}
            class="flex h-7 cursor-pointer items-center gap-1.5 rounded px-2 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-50"
            style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
          >
            <Show when={props.busy} fallback={<Play size={11} />}>
              <Loader2 size={11} class="animate-spin" />
            </Show>
            Start
          </button>
        }
      >
        <button
          type="button"
          onClick={() => setBatchStore("paused", (v) => !v)}
          class="flex h-7 cursor-pointer items-center gap-1.5 rounded border px-2 text-[11px]"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
        >
          <Show when={batchStore.paused} fallback={<Pause size={11} />}>
            <Play size={11} />
          </Show>
          {batchStore.paused ? "Resume" : "Pause"}
        </button>
        <button
          type="button"
          onClick={props.onCancel}
          class="flex h-7 cursor-pointer items-center gap-1.5 rounded border px-2 text-[11px]"
          style={{
            "background-color": "var(--vm-danger)",
            "border-color": "var(--vm-danger)",
            color: "var(--vm-accent-fg)",
          }}
        >
          <Square size={11} />
          Cancel all
        </button>
      </Show>
    </header>
  );
};

const Row: Component<{
  file: ReturnType<typeof batchStore.files.at>;
  onRemove: () => void;
  onRetry: () => void;
}> = (props) => {
  const f = () => props.file!;
  const showRetry = () => f().status === "failed";
  return (
    <li
      class="flex items-center gap-3 rounded border px-3 py-2 text-[12px]"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <StatusIcon status={f().status} />
      <div class="flex min-w-0 flex-1 flex-col">
        <div class="flex items-baseline gap-2">
          <span class="truncate font-medium" style={{ color: "var(--vm-text)" }}>
            {f().name}
          </span>
          <Show when={f().status === "processing"}>
            <span class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
              {f().stage}
            </span>
          </Show>
          <Show when={f().status === "done" && f().output}>
            <span class="truncate font-mono text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
              → {f().output}
            </span>
          </Show>
          <Show when={f().error}>
            <span class="font-mono text-[10px]" style={{ color: "var(--vm-danger)" }}>
              {f().error}
            </span>
          </Show>
        </div>
        <div
          class="mt-1 h-1 w-full rounded-full"
          style={{ "background-color": "var(--vm-surface-2)" }}
        >
          <div
            class="h-full rounded-full transition-all"
            style={{
              width: `${f().percent}%`,
              "background-color":
                f().status === "failed"
                  ? "var(--vm-danger)"
                  : f().status === "done"
                    ? "var(--vm-success)"
                    : "var(--vm-accent)",
            }}
          />
        </div>
      </div>
      <Show when={showRetry()}>
        <button
          type="button"
          onClick={props.onRetry}
          title="Retry"
          class="grid h-6 w-6 cursor-pointer place-items-center rounded"
          style={{ color: "var(--vm-text-muted)" }}
        >
          <RotateCcw size={11} />
        </button>
      </Show>
      <button
        type="button"
        onClick={props.onRemove}
        title="Remove"
        class="grid h-6 w-6 cursor-pointer place-items-center rounded"
        style={{ color: "var(--vm-text-faint)" }}
      >
        <X size={11} />
      </button>
    </li>
  );
};

const StatusIcon: Component<{ status: string }> = (props) => {
  return (
    <span class="grid h-5 w-5 shrink-0 place-items-center">
      <Show when={props.status === "queued"}>
        <span class="h-2 w-2 rounded-full" style={{ "background-color": "var(--vm-text-faint)" }} />
      </Show>
      <Show when={props.status === "processing"}>
        <Loader2 size={12} class="animate-spin" style={{ color: "var(--vm-accent)" }} />
      </Show>
      <Show when={props.status === "done"}>
        <CheckCircle2 size={12} style={{ color: "var(--vm-success)" }} />
      </Show>
      <Show when={props.status === "failed"}>
        <XCircle size={12} style={{ color: "var(--vm-danger)" }} />
      </Show>
    </span>
  );
};

const FORMATS: BatchFormat[] = ["svg", "eps", "pdf", "ai", "emf", "dxf", "png", "jpg", "tiff", "webp"];

const BottomBar: Component<{ onPickFolder: () => void }> = (props) => {
  return (
    <div
      class="flex items-center gap-3 border-t px-4 py-2"
      style={{ "border-color": "var(--vm-border)" }}
    >
      <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        Output folder:
      </span>
      <Show
        when={batchStore.output.folder}
        fallback={
          <span class="text-[11px] italic" style={{ color: "var(--vm-text-faint)" }}>
            (not set)
          </span>
        }
      >
        <span class="truncate font-mono text-[11px]" style={{ color: "var(--vm-text)" }}>
          {batchStore.output.folder}
        </span>
      </Show>
      <button
        type="button"
        onClick={props.onPickFolder}
        class="flex h-7 cursor-pointer items-center gap-1 rounded border px-2 text-[11px]"
        style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
      >
        <FolderOpen size={11} />
        Browse…
      </button>
      <div class="mx-2 h-4 w-px" style={{ "background-color": "var(--vm-border)" }} />
      <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        Template:
      </span>
      <input
        type="text"
        value={batchStore.output.filenameTemplate}
        onInput={(e) => setBatchStore("output", "filenameTemplate", e.currentTarget.value)}
        class="h-7 w-48 rounded border px-2 font-mono text-[11px]"
        style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text)" }}
      />
      <div class="mx-2 h-4 w-px" style={{ "background-color": "var(--vm-border)" }} />
      <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        Format:
      </span>
      <select
        value={batchStore.settings.format}
        onChange={(e) => setBatchStore("settings", "format", e.currentTarget.value as BatchFormat)}
        class="h-7 rounded border px-1 text-[11px] uppercase"
        style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text)" }}
      >
        <For each={FORMATS}>{(f) => <option value={f}>{f.toUpperCase()}</option>}</For>
      </select>
    </div>
  );
};

export default BatchProcessingPage;
