import { createStore } from "solid-js/store";
import { ipc, type ExportFormat } from "~/lib/ipc";

/**
 * Export presets — a preset bundles a checklist of formats, per-format
 * options, a resolution policy, a filename template, and a set of
 * destination folders. "Export with Preset" iterates the full Cartesian
 * product (formats × folders) and writes the rendered filename in each.
 *
 * Persisted at `%APPDATA%\Vectoria\export_presets.json` via the
 * `load_export_presets` / `save_export_presets` IPC commands. The Rust
 * side stores opaque JSON so this file owns the schema; bumping
 * `SCHEMA_VERSION` invalidates on-disk state at next load if needed.
 *
 * See DECISIONS 067 for the JSON-blob persistence rationale.
 */

const SCHEMA_VERSION = 1;

/** Subset of `ExportFormat["kind"]` — every format the preset UI can
 *  emit. Mirrors the discriminated union in `lib/ipc.ts`. */
export type FormatKind =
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

export const ALL_FORMATS: FormatKind[] = [
  "svg",
  "eps",
  "pdf",
  "ai",
  "emf",
  "dxf",
  "png",
  "jpg",
  "tiff",
  "webp",
];

export const FORMAT_LABELS: Record<FormatKind, string> = {
  svg: "SVG",
  eps: "EPS",
  pdf: "PDF",
  ai: "AI",
  emf: "EMF",
  dxf: "DXF",
  png: "PNG",
  jpg: "JPG",
  tiff: "TIFF",
  webp: "WEBP",
};

export const VECTOR_FORMATS: FormatKind[] = ["svg", "eps", "pdf", "ai", "emf", "dxf"];
export const RASTER_FORMATS: FormatKind[] = ["png", "jpg", "tiff", "webp"];

export interface FormatOpts {
  /** SVG pretty-print on save (default true). */
  pretty?: boolean;
  /** JPG / WEBP quality 1-100 (default 85). */
  quality?: number;
  /** WebP lossless toggle (default true — image 0.25 only ships
   *  lossless, see DECISIONS 066). */
  lossless?: boolean;
  /** TIFF alpha channel (default true). */
  alpha?: boolean;
}

export type ResolutionMode = "width" | "height" | "megapixels" | "longest" | "scale";

export interface ResolutionPolicy {
  mode: ResolutionMode;
  /** Numeric value — interpreted per mode:
   *   - width / height / longest: pixels (or unit-converted)
   *   - megapixels: total pixels in millions (e.g. 4 → 2000×2000 at 1:1)
   *   - scale: percentage of the source dimensions */
  value: number;
  /** Unit for width / height / longest. Irrelevant for megapixels/scale. */
  unit: "px" | "cm" | "in" | "mm";
}

export interface ExportPreset {
  id: string;
  name: string;
  /** Which formats are enabled in this preset. */
  formats: FormatKind[];
  /** Per-format option payload. Only consulted for the formats listed
   *  in `formats` (others are kept around so toggling a format off
   *  and back on preserves the prior options). */
  opts: Record<FormatKind, FormatOpts>;
  resolution: ResolutionPolicy;
  /** Filename template — supports `{name}`, `{name_no_ext}`,
   *  `{date}`, `{w}x{h}`, `{format}`, `{preset}`. The `.<ext>` is
   *  appended automatically per format. */
  filenameTemplate: string;
  /** Destination folders. Empty = the preset prompts a Save As dialog
   *  on every export. */
  folders: string[];
  /** True when the preset was seeded by the app (cannot delete, can
   *  duplicate). Distinguishes "Web" / "Print" / "Stock" defaults
   *  from user-created presets. */
  builtin: boolean;
}

interface PresetsState {
  schema: number;
  presets: ExportPreset[];
  activeId: string | null;
  loaded: boolean;
}

const [exportPresetsStore, setExportPresetsStore] = createStore<PresetsState>({
  schema: SCHEMA_VERSION,
  presets: [],
  activeId: null,
  loaded: false,
});

export { exportPresetsStore, setExportPresetsStore };

/** Random ULID-ish identifier. Tauri's `new_layer_id` IPC would also
 *  work but adds a round-trip; `Math.random` + timestamp is enough
 *  for in-process uniqueness here. */
export function newPresetId(): string {
  return `prst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function defaultOpts(): Record<FormatKind, FormatOpts> {
  return {
    svg: { pretty: true },
    eps: {},
    pdf: {},
    ai: {},
    emf: {},
    dxf: {},
    png: {},
    jpg: { quality: 85 },
    tiff: { alpha: true },
    webp: { quality: 85, lossless: true },
  };
}

function builtinPresets(): ExportPreset[] {
  return [
    {
      id: "builtin-web",
      name: "Web (SVG + PNG @ 1024 longest)",
      formats: ["svg", "png"],
      opts: defaultOpts(),
      resolution: { mode: "longest", value: 1024, unit: "px" },
      filenameTemplate: "{name_no_ext}.{format}",
      folders: [],
      builtin: true,
    },
    {
      id: "builtin-print",
      name: "Print (EPS + PNG @ 300 dpi)",
      formats: ["eps", "png"],
      opts: defaultOpts(),
      // 300 dpi × 8 in ≈ 2400 px on the long side; users tune per-job.
      resolution: { mode: "longest", value: 2400, unit: "px" },
      filenameTemplate: "{name_no_ext}-print.{format}",
      folders: [],
      builtin: true,
    },
    {
      id: "builtin-stock",
      name: "Stock package (EPS + SVG + PNG@4MP + JPG@2MP)",
      formats: ["eps", "svg", "png", "jpg"],
      opts: defaultOpts(),
      resolution: { mode: "megapixels", value: 4, unit: "px" },
      filenameTemplate: "{name_no_ext}-{format}-{w}x{h}.{format}",
      folders: [],
      builtin: true,
    },
  ];
}

/** Load from disk + seed defaults if first run. Safe to call multiple
 *  times — subsequent calls are no-ops while `loaded` is true. */
export async function initExportPresets(): Promise<void> {
  if (exportPresetsStore.loaded) return;
  let presets: ExportPreset[] = [];
  let activeId: string | null = null;
  try {
    const raw = (await ipc.loadExportPresets()) as { schema?: number; presets?: ExportPreset[]; activeId?: string | null } | null;
    if (raw && Array.isArray(raw.presets) && raw.schema === SCHEMA_VERSION) {
      presets = raw.presets;
      activeId = raw.activeId ?? presets[0]?.id ?? null;
    }
  } catch {
    // First run / corrupted store / no Tauri shell — fall through to
    // seeding. The UI shows the defaults regardless.
  }
  if (presets.length === 0) {
    presets = builtinPresets();
    activeId = presets[0]!.id;
  }
  setExportPresetsStore({ presets, activeId, loaded: true });
}

/** Persist the current store contents. Called after every mutation;
 *  cheap enough to not need debouncing for the few-KB JSON file. */
export async function persistExportPresets(): Promise<void> {
  const payload = {
    schema: SCHEMA_VERSION,
    presets: exportPresetsStore.presets,
    activeId: exportPresetsStore.activeId,
  };
  try {
    await ipc.saveExportPresets(payload);
  } catch (e) {
    console.warn("export preset persist failed", e);
  }
}

export function activePreset(): ExportPreset | null {
  const id = exportPresetsStore.activeId;
  if (!id) return null;
  return exportPresetsStore.presets.find((p) => p.id === id) ?? null;
}

export function setActivePreset(id: string) {
  setExportPresetsStore("activeId", id);
  void persistExportPresets();
}

export function updatePreset(id: string, patch: Partial<ExportPreset>) {
  setExportPresetsStore("presets", (list) =>
    list.map((p) => (p.id === id ? { ...p, ...patch } : p)),
  );
  void persistExportPresets();
}

export function addPreset(name: string): ExportPreset {
  const fresh: ExportPreset = {
    id: newPresetId(),
    name,
    formats: ["svg", "png"],
    opts: defaultOpts(),
    resolution: { mode: "longest", value: 1024, unit: "px" },
    filenameTemplate: "{name_no_ext}.{format}",
    folders: [],
    builtin: false,
  };
  setExportPresetsStore("presets", (list) => [...list, fresh]);
  setActivePreset(fresh.id);
  return fresh;
}

export function duplicatePreset(id: string): ExportPreset | null {
  const src = exportPresetsStore.presets.find((p) => p.id === id);
  if (!src) return null;
  const copy: ExportPreset = {
    ...src,
    id: newPresetId(),
    name: src.name + " (copy)",
    builtin: false,
  };
  setExportPresetsStore("presets", (list) => [...list, copy]);
  setActivePreset(copy.id);
  return copy;
}

export function renamePreset(id: string, name: string) {
  updatePreset(id, { name });
}

export function deletePreset(id: string) {
  const target = exportPresetsStore.presets.find((p) => p.id === id);
  if (!target || target.builtin) return;
  setExportPresetsStore("presets", (list) => list.filter((p) => p.id !== id));
  if (exportPresetsStore.activeId === id) {
    setActivePreset(exportPresetsStore.presets[0]?.id ?? "");
  } else {
    void persistExportPresets();
  }
}

/** Map a preset's resolution policy + source artboard size to a
 *  concrete (width, height) in pixels. Aspect ratio is preserved
 *  across every mode. */
export function resolveRasterSize(
  policy: ResolutionPolicy,
  sourceW: number,
  sourceH: number,
): { width: number; height: number } {
  const aspect = sourceH > 0 ? sourceW / sourceH : 1;
  const px = (v: number, unit: ResolutionPolicy["unit"]) => {
    switch (unit) {
      case "px":
        return v;
      case "in":
        return v * 96;
      case "cm":
        return (v * 96) / 2.54;
      case "mm":
        return (v * 96) / 25.4;
    }
  };
  switch (policy.mode) {
    case "width": {
      const w = Math.max(1, Math.round(px(policy.value, policy.unit)));
      return { width: w, height: Math.max(1, Math.round(w / aspect)) };
    }
    case "height": {
      const h = Math.max(1, Math.round(px(policy.value, policy.unit)));
      return { width: Math.max(1, Math.round(h * aspect)), height: h };
    }
    case "longest": {
      const longest = Math.max(1, Math.round(px(policy.value, policy.unit)));
      if (aspect >= 1) {
        return { width: longest, height: Math.max(1, Math.round(longest / aspect)) };
      }
      return { width: Math.max(1, Math.round(longest * aspect)), height: longest };
    }
    case "megapixels": {
      const total = Math.max(0.001, policy.value) * 1_000_000;
      const h = Math.sqrt(total / aspect);
      const w = h * aspect;
      return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
    }
    case "scale": {
      const f = Math.max(0.0001, policy.value) / 100;
      return {
        width: Math.max(1, Math.round(sourceW * f)),
        height: Math.max(1, Math.round(sourceH * f)),
      };
    }
  }
}

/** Build the per-format `ExportFormat` payload that `ipc.exportTo`
 *  expects, given a preset entry + the resolved raster size. */
export function makeExportFormat(
  kind: FormatKind,
  opts: FormatOpts,
  size: { width: number; height: number },
): ExportFormat {
  switch (kind) {
    case "svg":
      return { kind: "svg", pretty: opts.pretty ?? true };
    case "eps":
      return { kind: "eps" };
    case "pdf":
      return { kind: "pdf" };
    case "ai":
      return { kind: "ai" };
    case "emf":
      return { kind: "emf" };
    case "dxf":
      return { kind: "dxf" };
    case "png":
      return { kind: "png", width: size.width, height: size.height };
    case "jpg":
      return {
        kind: "jpg",
        width: size.width,
        height: size.height,
        quality: opts.quality ?? 85,
      };
    case "tiff":
      return {
        kind: "tiff",
        width: size.width,
        height: size.height,
        alpha: opts.alpha ?? true,
      };
    case "webp":
      return {
        kind: "webp",
        width: size.width,
        height: size.height,
        quality: opts.quality ?? 85,
        lossless: opts.lossless ?? true,
      };
  }
}
