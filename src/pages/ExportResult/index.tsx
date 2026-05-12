import {
  Show,
  createSignal,
  onMount,
  type Component,
} from "solid-js";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  ChevronLeft,
  Download,
  Loader2,
  PackageOpen,
  Save,
  Zap,
} from "lucide-solid";
import { project } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { ipc } from "~/lib/ipc";
import {
  activePreset,
  initExportPresets,
  makeExportFormat,
  resolveRasterSize,
  type FormatKind,
} from "~/stores/exportPresetsStore";
import { renderFilename, runPresetExport } from "~/lib/exportRunner";
import { PresetList } from "./PresetList";
import { PresetForm } from "./PresetForm";
import { DragTarget } from "./DragTarget";
import { t } from "~/i18n";

/**
 * E19 export shell — left preset list, centre form, right drop dial.
 * The footer carries the three high-level actions: Save As (one
 * file), Quick Save (last format + name), Export with Preset (the
 * full Cartesian set).
 */
export const ExportResultPage: Component = () => {
  const [busy, setBusy] = createSignal<string | null>(null);
  const [info, setInfo] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  // Quick Save remembers the last (format, path) pair used by Save As
  // so the user can stamp out a sibling file without picking again.
  const [lastQuick, setLastQuick] = createSignal<{ format: FormatKind; path: string } | null>(null);

  onMount(() => {
    void initExportPresets();
  });

  const flash = (msg: string) => {
    setInfo(msg);
    setError(null);
  };
  const burn = (msg: string) => {
    setError(msg);
    setInfo(null);
  };

  const onSaveAs = async () => {
    const p = activePreset();
    const v = project.vector;
    if (!p || !v) return;
    const fmt = p.formats[0];
    if (!fmt) {
      burn("Pick at least one format in the preset.");
      return;
    }
    const baseName = stripExt(basename(project.source.path ?? "untitled"));
    let picked: string | null = null;
    try {
      picked = (await saveDialog({
        defaultPath: `${baseName}.${fmt}`,
        filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }],
      })) as string | null;
    } catch (e) {
      burn(`save dialog: ${(e as { message?: string })?.message ?? e}`);
      return;
    }
    if (!picked) return;
    setBusy("Saving…");
    try {
      const size = resolveRasterSize(
        p.resolution,
        project.source.width || 1024,
        project.source.height || 1024,
      );
      const payload = makeExportFormat(fmt, p.opts[fmt] ?? {}, size);
      const result = await ipc.exportTo(v.svg, payload, picked);
      flash(`Saved ${basename(picked)} (${formatBytes(result.bytesWritten)})`);
      setLastQuick({ format: fmt, path: picked });
    } catch (e) {
      burn((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(null);
    }
  };

  const onQuickSave = async () => {
    const q = lastQuick();
    if (!q || !project.vector) {
      burn("Use Save As… once first — Quick Save reuses the previous target.");
      return;
    }
    const p = activePreset();
    if (!p) return;
    setBusy("Quick saving…");
    try {
      const size = resolveRasterSize(
        p.resolution,
        project.source.width || 1024,
        project.source.height || 1024,
      );
      const payload = makeExportFormat(q.format, p.opts[q.format] ?? {}, size);
      const result = await ipc.exportTo(project.vector.svg, payload, q.path);
      flash(`Re-saved ${basename(q.path)} (${formatBytes(result.bytesWritten)})`);
    } catch (e) {
      burn((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(null);
    }
  };

  const onExportWithPreset = async () => {
    const p = activePreset();
    const v = project.vector;
    if (!p || !v) return;
    if (p.folders.length === 0) {
      burn("Add at least one destination folder to the preset, or use Save As… instead.");
      return;
    }
    if (p.formats.length === 0) {
      burn("Pick at least one format in the preset.");
      return;
    }
    setBusy("Exporting…");
    try {
      const report = await runPresetExport({
        svg: v.svg,
        sourceWidth: project.source.width || 1024,
        sourceHeight: project.source.height || 1024,
        sourceFilename: basename(project.source.path ?? "untitled"),
        preset: p,
      });
      if (report.failures === 0) {
        flash(
          `Exported ${report.successes} file${report.successes === 1 ? "" : "s"} (${formatBytes(report.totalBytes)}).`,
        );
      } else {
        burn(
          `Exported ${report.successes}, failed ${report.failures}. First error: ${
            report.entries.find((e) => e.error)?.error ?? "unknown"
          }`,
        );
      }
    } catch (e) {
      burn((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div class="flex h-full min-h-0 flex-col">
      <header
        class="flex items-center gap-3 border-b px-4 py-2"
        style={{ "border-color": "var(--vm-border)" }}
      >
        <h1 class="text-sm font-semibold">{t("exportResult.title")}</h1>
        <PresetPreviewHint />
        <div class="flex-1" />
        <Show when={project.vector}>
          {(v) => (
            <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
              {t("exportResult.stats", { paths: v().pathCount, anchors: v().anchorCount })}
            </span>
          )}
        </Show>
      </header>

      <div class="grid min-h-0 flex-1 grid-cols-[15rem_1fr_18rem] gap-3 p-3">
        <PresetList />
        <PresetForm />
        <DragTarget onWrote={flash} onError={burn} />
      </div>

      <FlashRow info={info()} error={error()} />

      <footer
        class="flex items-center justify-between gap-2 border-t px-4 py-2"
        style={{ "border-color": "var(--vm-border)" }}
      >
        <button
          type="button"
          onClick={() => setUiStore("currentPage", "path-smoothing")}
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
        >
          <ChevronLeft size={14} />
          {t("common.back")}
        </button>
        <div class="flex flex-1 items-center justify-end gap-1.5">
          <FooterButton
            onClick={onQuickSave}
            disabled={!lastQuick() || !project.vector}
            icon={Zap}
            label={t("exportResult.quickSave")}
            kind="ghost"
            busy={busy() === "Quick saving…"}
          />
          <FooterButton
            onClick={onSaveAs}
            disabled={!project.vector}
            icon={Save}
            label={t("exportResult.saveAs")}
            kind="ghost"
            busy={busy() === "Saving…"}
          />
          <FooterButton
            onClick={onExportWithPreset}
            disabled={!project.vector || (activePreset()?.folders.length ?? 0) === 0}
            icon={PackageOpen}
            label={t("exportResult.exportWithPreset")}
            kind="primary"
            busy={busy() === "Exporting…"}
          />
        </div>
      </footer>
    </div>
  );
};

const PresetPreviewHint: Component = () => {
  const p = activePreset;
  return (
    <Show when={p()}>
      {(preset) => (
        <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
          · {preset().formats.length} format{preset().formats.length === 1 ? "" : "s"}
          {preset().folders.length > 0
            ? ` × ${preset().folders.length} folder${preset().folders.length === 1 ? "" : "s"}`
            : ""}
        </span>
      )}
    </Show>
  );
};

const FlashRow: Component<{ info: string | null; error: string | null }> = (props) => {
  return (
    <Show when={props.info || props.error}>
      <div
        class="border-t px-4 py-2 text-[11px]"
        style={{
          "background-color": props.error
            ? "color-mix(in srgb, var(--vm-danger) 10%, transparent)"
            : "color-mix(in srgb, var(--vm-success) 10%, transparent)",
          "border-color": props.error ? "var(--vm-danger)" : "var(--vm-success)",
          color: props.error ? "var(--vm-danger)" : "var(--vm-success)",
        }}
      >
        <Show when={props.info}>
          <span class="flex items-center gap-1.5">
            <CheckCircle2 size={12} /> {props.info}
          </span>
        </Show>
        <Show when={props.error}>{props.error}</Show>
      </div>
    </Show>
  );
};

const FooterButton: Component<{
  onClick: () => void;
  disabled?: boolean;
  icon: Component<{ size?: number }>;
  label: string;
  kind: "primary" | "ghost";
  busy?: boolean;
}> = (props) => {
  const isPrimary = () => props.kind === "primary";
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled || props.busy}
      class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
      style={{
        "background-color": isPrimary() ? "var(--vm-accent)" : "var(--vm-surface)",
        "border-color": isPrimary() ? "var(--vm-accent)" : "var(--vm-border)",
        color: isPrimary() ? "var(--vm-accent-fg)" : "var(--vm-text)",
      }}
    >
      <Show when={props.busy} fallback={<props.icon size={12} />}>
        <Loader2 size={12} class="animate-spin" />
      </Show>
      {props.label}
    </button>
  );
};

function basename(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(i + 1) : p;
}
function stripExt(p: string): string {
  const i = p.lastIndexOf(".");
  return i > 0 ? p.slice(0, i) : p;
}
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

// Default export keeps Solid lazy() friendly (the router already
// imports the page via `lazy(() => import(...))`).
export default ExportResultPage;

// Keep `renderFilename` + `Download` icon imports referenced so they
// remain available for tests / future use without TS unused-locals
// warnings; both are part of the public lib surface that this page
// composes.
void renderFilename;
void Download;
