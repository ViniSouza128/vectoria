import { invoke } from "@tauri-apps/api/core";

/**
 * Typed wrappers around `@tauri-apps/api`'s `invoke`. One function per
 * Rust command. Keeping the contract here means the frontend never has
 * to know command name strings — they live in this file only.
 */

export interface AppInfo {
  name: string;
  version: string;
  build_profile: "debug" | "release";
}

export interface PlatformInfo {
  os: string;
  arch: string;
  family: string;
}

export interface ImageProbe {
  path: string;
  width: number;
  height: number;
  color: string;
  bytes: number;
}

export interface IngestedImage {
  path: string;
  width: number;
  height: number;
  color: string;
  bytes: number;
  url_like_path: string;
}

export interface RecentFile {
  path: string;
  last_opened: string;
  width: number;
  height: number;
  bytes: number;
}

export interface RecentFolder {
  path: string;
  last_visited: string;
}

export interface Recents {
  files: RecentFile[];
  folders: RecentFolder[];
}

export type Sensitivity = "low" | "medium" | "high";

export type BlendMode = "normal" | "multiply" | "screen" | "overlay";

export type LayerKind =
  | "background"
  | "bitmap"
  | "segmentation"
  | "fills"
  | "user-edits"
  | "custom";

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend: BlendMode;
  kind: LayerKind;
}

export interface LayerStack {
  layers: Layer[];
  activeId: string | null;
}

export type ColorKind = "solid" | "transparent";

/** Single palette colour. Mirrors `core::palette::PaletteEntry` on the Rust side. */
export interface PaletteEntry {
  rgb: [number, number, number];
  lab: [number, number, number];
  locked: boolean;
  name: string | null;
  kind: ColorKind;
}

export type AaRejection = "none" | "moderate" | "aggressive";

export interface SegmentationStageMs {
  decode_ms: number;
  assign_ms: number;
  cc1_ms: number;
  aa_ms: number;
  cc2_ms: number;
  rle_ms: number;
  heatmap_ms: number;
}

export interface SegmentationResult {
  width: number;
  height: number;
  region_count: number;
  rle_bytes: Uint8Array;
  heatmap_png: Uint8Array;
  elapsed_ms: number;
  stage_ms: SegmentationStageMs;
}

interface SegmentationRaw {
  width: number;
  height: number;
  region_count: number;
  rle_bytes: number[];
  heatmap_png: number[];
  elapsed_ms: number;
  stage_ms: SegmentationStageMs;
}

export interface VectorizeResult {
  svg: string;
  anchor_count: number;
  path_count: number;
  elapsed_ms: number;
}

export interface SmoothingParams {
  smoothness: number;
  numNodes: number;
  detectCorners: boolean;
  useAa: boolean;
}

export interface RegionOverride {
  regionId: number;
  config: SmoothingParams;
}

export interface VectorPathInfo {
  id: number;
  d: string;
  fill: string;
  area: number;
}

/**
 * Discriminated union mirroring `ExportFormat` in
 * `src-tauri/src/commands/export.rs`. The `kind` tag picks the writer
 * + each variant's extra fields constrain the per-format options at
 * compile time so the UI can't ship the wrong shape to Rust.
 */
export type ExportFormat =
  | { kind: "svg"; pretty: boolean }
  | { kind: "eps" }
  | { kind: "pdf" }
  | { kind: "ai" }
  | { kind: "emf" }
  | { kind: "dxf" }
  | { kind: "png"; width: number; height: number }
  | { kind: "jpg"; width: number; height: number; quality: number }
  | { kind: "tiff"; width: number; height: number; alpha: boolean }
  | { kind: "webp"; width: number; height: number; quality: number; lossless: boolean };

export interface ExportResult {
  bytesWritten: number;
  format: string;
}

/** Mirrors `BatchSettings` + `BatchOutput` in Rust's `core::batch`. */
export interface BatchStartInput {
  files: string[];
  settings: {
    paletteK: number;
    paletteSensitivity: string;
    minPixels: number;
    aaRejection: string;
    smoothing: {
      smoothness: number;
      numNodes: number;
      detectCorners: boolean;
      useAa: boolean;
    };
    format: string;
    rasterWidth: number | null;
    rasterHeight: number | null;
    jpgQuality: number | null;
    threads: number;
  };
  output: {
    folder: string;
    filenameTemplate: string;
  };
}

export interface TaskProgress {
  taskId: string;
  percent: number;
  stage: string;
}

export interface ProjectManifestSource {
  filename: string;
  width: number;
  height: number;
  format: string;
}

export interface ProjectManifest {
  schema: number;
  id: string;
  name: string;
  createdAt: string;
  modifiedAt: string;
  appVersion: string;
  source: ProjectManifestSource;
  lastPage: string;
}

export interface ProjectSegmentationDto {
  width: number;
  height: number;
  regionCount: number;
  rleBytes: number[];
}

export interface ProjectStateDto {
  manifest: ProjectManifest;
  sourcePath: string;
  palette: PaletteEntry[];
  segmentation: ProjectSegmentationDto | null;
  svg: string | null;
  layers: LayerStack;
  paletteUi: unknown;
  segmentationUi: unknown;
  smoothingUi: unknown;
}

export const ipc = {
  getAppInfo: () => invoke<AppInfo>("get_app_info"),
  getPlatformInfo: () => invoke<PlatformInfo>("get_platform_info"),
  probeImage: (path: string) => invoke<ImageProbe>("probe_image", { path }),
  ingestImage: (path: string) => invoke<IngestedImage>("ingest_image", { path }),
  getRecents: () => invoke<Recents>("get_recents"),
  removeRecent: (path: string) => invoke<Recents>("remove_recent", { path }),
  clearRecents: () => invoke<Recents>("clear_recents"),
  quantizePalette: (
    path: string,
    k: number,
    locked: PaletteEntry[],
    sensitivity: Sensitivity,
  ) => invoke<PaletteEntry[]>("quantize_palette", { path, k, locked, sensitivity }),
  autoDetectK: (path: string) => invoke<number>("auto_detect_k", { path }),
  runSegmentation: async (
    path: string,
    palette: PaletteEntry[],
    minPixels: number,
    aaRejection: AaRejection,
  ): Promise<SegmentationResult> => {
    const raw = await invoke<SegmentationRaw>("run_segmentation", {
      path,
      palette,
      minPixels,
      aaRejection,
    });
    return {
      width: raw.width,
      height: raw.height,
      region_count: raw.region_count,
      rle_bytes: Uint8Array.from(raw.rle_bytes),
      heatmap_png: Uint8Array.from(raw.heatmap_png),
      elapsed_ms: raw.elapsed_ms,
      stage_ms: raw.stage_ms,
    };
  },
  vectorize: (
    palette: PaletteEntry[],
    width: number,
    height: number,
    rleBytes: Uint8Array,
    smoothness: number,
    numNodes: number,
    detectCorners: boolean,
    useAa: boolean,
  ) =>
    invoke<VectorizeResult>("vectorize", {
      palette,
      width,
      height,
      rleBytes: Array.from(rleBytes),
      smoothness,
      numNodes,
      detectCorners,
      useAa,
    }),
  vectorizeWithOverrides: (
    palette: PaletteEntry[],
    width: number,
    height: number,
    rleBytes: Uint8Array,
    defaults: SmoothingParams,
    overrides: RegionOverride[],
  ) =>
    invoke<VectorizeResult>("vectorize_with_overrides", {
      palette,
      width,
      height,
      rleBytes: Array.from(rleBytes),
      defaults,
      overrides,
    }),
  regionAt: (width: number, height: number, rleBytes: Uint8Array, x: number, y: number) =>
    invoke<number | null>("region_at", {
      width,
      height,
      rleBytes: Array.from(rleBytes),
      x,
      y,
    }),
  saveSvg: (svg: string, targetPath: string, pretty: boolean) =>
    invoke<void>("save_svg", { svg, targetPath, pretty }),
  exportPng: (svg: string, targetPath: string, width: number, height: number) =>
    invoke<void>("export_png", { svg, targetPath, width, height }),
  /**
   * Multi-format export (Phase 5). One IPC call, the Rust dispatcher
   * picks the right writer in `core::export`. Vector formats (EPS / AI
   * / PDF / EMF / DXF) ignore the raster size fields; raster formats
   * (PNG / JPG / TIFF / WEBP) require them. The discriminated union
   * mirrors `ExportFormat` in `src-tauri/src/commands/export.rs` —
   * keep them in sync.
   */
  exportTo: (svg: string, format: ExportFormat, targetPath: string) =>
    invoke<ExportResult>("export_to", { svg, format, targetPath }),
  /** Read `%APPDATA%\Vectoria\export_presets.json`. Returns `null` if
   *  the file doesn't exist yet — the frontend then seeds the
   *  defaults via `seedDefaultPresets()`. */
  loadExportPresets: () => invoke<unknown>("load_export_presets"),
  saveExportPresets: (data: unknown) =>
    invoke<void>("save_export_presets", { data }),
  loadSettings: () => invoke<unknown>("load_settings"),
  saveSettings: (data: unknown) => invoke<void>("save_settings", { data }),
  loadShortcuts: () => invoke<unknown>("load_shortcuts"),
  saveShortcuts: (data: unknown) => invoke<void>("save_shortcuts", { data }),
  getAppDataFolder: () => invoke<string>("get_app_data_folder"),
  openAppDataFolder: () => invoke<void>("open_app_data_folder"),
  clearCaches: () => invoke<number>("clear_caches"),
  resetAppData: () => invoke<number>("reset_app_data"),
  /** Returns `#RRGGBB` or null when the accent isn't readable
   *  (non-Windows, or the DWM registry key is missing). */
  getWin11Accent: () => invoke<string | null>("get_win11_accent"),
  startBatch: (input: BatchStartInput) => invoke<{ jobId: string }>("start_batch", { input }),
  cancelBatch: (jobId: string) => invoke<boolean>("cancel_batch", { input: { jobId } }),
  saveProject: (targetPath: string, state: ProjectStateDto) =>
    invoke<void>("save_project", { targetPath, state }),
  loadProject: (sourcePath: string) =>
    invoke<ProjectStateDto>("load_project", { sourcePath }),
  getThumbnail: async (path: string): Promise<Uint8Array> => {
    const raw = await invoke<number[]>("get_thumbnail", { path });
    return Uint8Array.from(raw);
  },
  newLayerId: () => invoke<string>("new_layer_id"),
  hitTestPath: (svg: string, x: number, y: number) =>
    invoke<number | null>("hit_test_path", { svg, x, y }),
  listVectorPaths: (svg: string) =>
    invoke<VectorPathInfo[]>("list_vector_paths", { svg }),
  pathsByColor: (svg: string, hex: string) =>
    invoke<number[]>("paths_by_color", { svg, hex }),
  smallPaths: (svg: string, thresholdPx2: number) =>
    invoke<number[]>("small_paths", { svg, thresholdPx2 }),
  removePaths: (svg: string, ids: number[]) =>
    invoke<string>("remove_paths", { svg, ids }),
} as const;
