import { For, Show, createMemo, type Component } from "solid-js";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FolderPlus, X } from "lucide-solid";
import { project } from "~/stores/projectStore";
import {
  ALL_FORMATS,
  FORMAT_LABELS,
  RASTER_FORMATS,
  VECTOR_FORMATS,
  activePreset,
  resolveRasterSize,
  updatePreset,
  type ExportPreset,
  type FormatKind,
  type ResolutionMode,
  type ResolutionPolicy,
} from "~/stores/exportPresetsStore";
import { renderFilename } from "~/lib/exportRunner";

/**
 * Center column of Export Result. All edits route through
 * `updatePreset` so changes persist immediately. The form auto-disables
 * for the builtin presets' name + folder list... no — actually we let
 * the user edit builtins too because the persisted copy survives the
 * default re-seed (defaults only seed on a completely empty store).
 */
export const PresetForm: Component = () => {
  const p = activePreset;
  return (
    <Show
      when={p()}
      fallback={
        <div
          class="flex h-full items-center justify-center rounded-md border text-sm"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)", color: "var(--vm-text-faint)" }}
        >
          Pick or create a preset on the left to start.
        </div>
      }
    >
      {(preset) => <Inner preset={preset()} />}
    </Show>
  );
};

const Inner: Component<{ preset: ExportPreset }> = (props) => {
  return (
    <section
      class="flex h-full min-h-0 flex-col gap-3 overflow-y-auto rounded-md border p-4"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <FormatChecklist preset={props.preset} />
      <PerFormatOptions preset={props.preset} />
      <ResolutionEditor preset={props.preset} />
      <FilenameTemplate preset={props.preset} />
      <FolderList preset={props.preset} />
    </section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Section: Formats
// ─────────────────────────────────────────────────────────────────────────────

const FormatChecklist: Component<{ preset: ExportPreset }> = (props) => {
  const isOn = (k: FormatKind) => props.preset.formats.includes(k);
  const toggle = (k: FormatKind) => {
    const next = isOn(k)
      ? props.preset.formats.filter((x) => x !== k)
      : [...props.preset.formats, k];
    updatePreset(props.preset.id, { formats: next });
  };
  return (
    <Section title="Formats" hint="One file per checked format.">
      <div class="grid grid-cols-5 gap-1.5">
        <For each={ALL_FORMATS}>
          {(k) => (
            <button
              type="button"
              onClick={() => toggle(k)}
              class="flex h-8 cursor-pointer items-center justify-center gap-1 rounded border text-[11px] font-mono uppercase transition-colors"
              style={{
                "background-color": isOn(k) ? "var(--vm-accent)" : "var(--vm-surface-2)",
                "border-color": isOn(k) ? "var(--vm-accent)" : "var(--vm-border)",
                color: isOn(k) ? "var(--vm-accent-fg)" : "var(--vm-text-muted)",
              }}
            >
              {FORMAT_LABELS[k]}
            </button>
          )}
        </For>
      </div>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Section: Per-format options
// ─────────────────────────────────────────────────────────────────────────────

const PerFormatOptions: Component<{ preset: ExportPreset }> = (props) => {
  const selected = () => props.preset.formats;
  return (
    <Show when={selected().length > 0}>
      <Section title="Format options">
        <div class="flex flex-col gap-1.5">
          <For each={selected()}>
            {(k) => <OptionsRow preset={props.preset} format={k} />}
          </For>
        </div>
      </Section>
    </Show>
  );
};

const OptionsRow: Component<{ preset: ExportPreset; format: FormatKind }> = (props) => {
  const opts = () => props.preset.opts[props.format] ?? {};
  const setOpt = (key: "pretty" | "quality" | "alpha" | "lossless", value: number | boolean) => {
    const next = { ...props.preset.opts, [props.format]: { ...opts(), [key]: value } };
    updatePreset(props.preset.id, { opts: next });
  };
  return (
    <div
      class="flex items-center gap-3 rounded border px-2 py-1.5 text-[11px]"
      style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)" }}
    >
      <span class="w-12 font-mono uppercase" style={{ color: "var(--vm-text)" }}>
        {FORMAT_LABELS[props.format]}
      </span>
      <Show when={props.format === "svg"}>
        <Checkbox label="Pretty-print" checked={opts().pretty ?? true} onChange={(v) => setOpt("pretty", v)} />
      </Show>
      <Show when={props.format === "jpg"}>
        <RangeRow label="Quality" min={1} max={100} value={opts().quality ?? 85} onChange={(v) => setOpt("quality", v)} />
      </Show>
      <Show when={props.format === "tiff"}>
        <Checkbox label="Alpha channel" checked={opts().alpha ?? true} onChange={(v) => setOpt("alpha", v)} />
      </Show>
      <Show when={props.format === "webp"}>
        <RangeRow label="Quality" min={1} max={100} value={opts().quality ?? 85} onChange={(v) => setOpt("quality", v)} />
        <Checkbox label="Lossless" checked={opts().lossless ?? true} onChange={(v) => setOpt("lossless", v)} />
      </Show>
      <Show
        when={
          props.format !== "svg" &&
          props.format !== "jpg" &&
          props.format !== "tiff" &&
          props.format !== "webp"
        }
      >
        <span style={{ color: "var(--vm-text-faint)" }}>No options.</span>
      </Show>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Section: Resolution
// ─────────────────────────────────────────────────────────────────────────────

const RESOLUTION_MODES: { value: ResolutionMode; label: string }[] = [
  { value: "width", label: "Width" },
  { value: "height", label: "Height" },
  { value: "longest", label: "Longest side" },
  { value: "megapixels", label: "Megapixels" },
  { value: "scale", label: "Scale %" },
];

const ResolutionEditor: Component<{ preset: ExportPreset }> = (props) => {
  const policy = () => props.preset.resolution;
  const setPolicy = (patch: Partial<ResolutionPolicy>) =>
    updatePreset(props.preset.id, { resolution: { ...policy(), ...patch } });
  const previewSize = createMemo(() =>
    resolveRasterSize(policy(), project.source.width || 1024, project.source.height || 1024),
  );
  const useUnit = () => policy().mode === "width" || policy().mode === "height" || policy().mode === "longest";
  return (
    <Section title="Resolution" hint="Affects raster output only.">
      <div class="flex items-center gap-2">
        <select
          class="h-7 rounded border px-1 text-[12px]"
          style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text)" }}
          value={policy().mode}
          onChange={(e) => setPolicy({ mode: e.currentTarget.value as ResolutionMode })}
        >
          <For each={RESOLUTION_MODES}>{(m) => <option value={m.value}>{m.label}</option>}</For>
        </select>
        <input
          type="number"
          min={1}
          step={policy().mode === "scale" || policy().mode === "megapixels" ? 0.1 : 1}
          value={policy().value}
          onInput={(e) => setPolicy({ value: parseFloat(e.currentTarget.value) || 1 })}
          class="h-7 w-24 rounded border px-2 text-[12px]"
          style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text)" }}
        />
        <Show when={useUnit()}>
          <select
            class="h-7 rounded border px-1 text-[12px]"
            style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text)" }}
            value={policy().unit}
            onChange={(e) => setPolicy({ unit: e.currentTarget.value as ResolutionPolicy["unit"] })}
          >
            <option value="px">px</option>
            <option value="cm">cm</option>
            <option value="in">in</option>
            <option value="mm">mm</option>
          </select>
        </Show>
        <span class="ml-2 text-[11px] tabular-nums" style={{ color: "var(--vm-text-muted)" }}>
          → {previewSize().width} × {previewSize().height} px
        </span>
      </div>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Section: Filename template
// ─────────────────────────────────────────────────────────────────────────────

const FilenameTemplate: Component<{ preset: ExportPreset }> = (props) => {
  const size = createMemo(() =>
    resolveRasterSize(props.preset.resolution, project.source.width || 1024, project.source.height || 1024),
  );
  const sourceFilename = () => basename(project.source.path ?? "untitled.png");
  const preview = createMemo(() => {
    const formats = props.preset.formats.length > 0 ? props.preset.formats : (["svg"] as FormatKind[]);
    return formats.map((f) =>
      renderFilename({
        template: props.preset.filenameTemplate,
        sourceFilename: sourceFilename(),
        format: f,
        size: size(),
        presetName: props.preset.name,
      }),
    );
  });
  return (
    <Section
      title="Filename template"
      hint="Placeholders: {name}, {name_no_ext}, {date}, {w}x{h}, {format}, {preset}"
    >
      <input
        value={props.preset.filenameTemplate}
        onInput={(e) => updatePreset(props.preset.id, { filenameTemplate: e.currentTarget.value })}
        class="h-8 rounded border px-2 text-[12px] font-mono"
        style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text)" }}
      />
      <Show when={preview().length > 0}>
        <ul class="flex flex-col gap-0.5 pl-2">
          <For each={preview()}>
            {(name) => (
              <li class="text-[11px] font-mono" style={{ color: "var(--vm-text-faint)" }}>
                → {name}
              </li>
            )}
          </For>
        </ul>
      </Show>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Section: Destination folders
// ─────────────────────────────────────────────────────────────────────────────

const FolderList: Component<{ preset: ExportPreset }> = (props) => {
  const onAdd = async () => {
    try {
      const picked = await openDialog({ directory: true, multiple: false });
      if (typeof picked === "string") {
        updatePreset(props.preset.id, { folders: [...props.preset.folders, picked] });
      }
    } catch (e) {
      console.warn("folder pick failed", e);
    }
  };
  const remove = (idx: number) => {
    const next = props.preset.folders.slice();
    next.splice(idx, 1);
    updatePreset(props.preset.id, { folders: next });
  };
  return (
    <Section
      title="Destinations"
      hint="One file set per folder. Leave empty to prompt Save As per format."
    >
      <ul class="flex flex-col gap-1">
        <For each={props.preset.folders}>
          {(folder, i) => (
            <li
              class="flex h-7 items-center gap-1 rounded border px-2 text-[11px]"
              style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)" }}
            >
              <span class="flex-1 truncate font-mono" title={folder}>
                {folder}
              </span>
              <button
                type="button"
                class="grid h-5 w-5 cursor-pointer place-items-center rounded"
                style={{ color: "var(--vm-text-faint)" }}
                onClick={() => remove(i())}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
              >
                <X size={11} />
              </button>
            </li>
          )}
        </For>
      </ul>
      <button
        type="button"
        onClick={onAdd}
        class="flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded border text-[11px] transition-colors"
        style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text-muted)" }}
        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-2)")}
      >
        <FolderPlus size={11} />
        Add folder
      </button>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Tiny shared widgets
// ─────────────────────────────────────────────────────────────────────────────

const Section: Component<{ title: string; hint?: string; children: any }> = (props) => (
  <section class="flex flex-col gap-1.5">
    <header>
      <h3 class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text-muted)" }}>
        {props.title}
      </h3>
      <Show when={props.hint}>
        <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
          {props.hint}
        </p>
      </Show>
    </header>
    {props.children}
  </section>
);

const Checkbox: Component<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = (props) => (
  <label class="flex cursor-pointer items-center gap-1.5">
    <input
      type="checkbox"
      checked={props.checked}
      onChange={(e) => props.onChange(e.currentTarget.checked)}
    />
    <span>{props.label}</span>
  </label>
);

const RangeRow: Component<{
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}> = (props) => (
  <label class="flex items-center gap-1.5">
    <span style={{ color: "var(--vm-text-muted)" }}>{props.label}</span>
    <input
      type="range"
      min={props.min}
      max={props.max}
      value={props.value}
      onInput={(e) => props.onChange(parseInt(e.currentTarget.value, 10))}
    />
    <span class="w-7 text-right tabular-nums" style={{ color: "var(--vm-text)" }}>
      {props.value}
    </span>
  </label>
);

function basename(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(i + 1) : p;
}

// Keep the unused-format-buckets exports referenced so future calls
// from a sub-component don't drift away from this file's barrel.
export const _kinds = { VECTOR_FORMATS, RASTER_FORMATS };
