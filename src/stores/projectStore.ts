import { createStore } from "solid-js/store";
import type {
  AaRejection,
  BlendMode,
  ColorKind,
  Layer,
  LayerKind,
  LayerStack,
  PaletteEntry,
  ProjectManifest,
  SegmentationResult,
} from "~/lib/ipc";

export type { PaletteEntry, Layer, LayerKind, LayerStack, BlendMode, ColorKind };

export type LayerKey = "bitmap" | "segments" | "vector" | "paths";

export interface LayerVisibility {
  bitmap: boolean;
  segments: boolean;
  vector: boolean;
  paths: boolean;
}

export interface SegmentationUiState {
  /** 0..100. Higher = keep more (finer) regions. Maps to an effective
   * min-pixels threshold on the backend together with `minPixels`. */
  complexity: number;
  minPixels: number;
  aaRejection: AaRejection;
  autoUpdate: boolean;
  showHeatmap: boolean;
  /** 0..255 — heatmap pixels below this gap value tint red. 0 disables. */
  heatmapThreshold: number;
  /** Split-view divider position in percent (0..100). */
  splitPct: number;
  layers: LayerVisibility;
}

export interface SmoothingRegionOverride {
  smoothness: number;
  numNodes: number;
  detectCorners: boolean;
  useAa: boolean;
}

/** In-memory segmentation result. Owned by the project so persistence to
 *  `.vmproj` (E04) becomes a no-op on save. */
export type SegmentationState = SegmentationResult | null;

export interface SmoothingUiState {
  smoothness: number;
  numNodes: number;
  detectCorners: boolean;
  useAa: boolean;
  autoUpdate: boolean;
  /** Per-region overrides keyed by canonical region_id (smallest packed
   *  pixel index in the connected component). */
  regionOverrides: Record<string, SmoothingRegionOverride>;
  /** region_id currently being edited inline; null = global view. */
  selectedRegionId: number | null;
  showHeatmap: boolean;
  /** 0..255 — pixels below this gap tint red in the heatmap overlay. */
  heatmapThreshold: number;
}

export interface VectorState {
  svg: string;
  anchorCount: number;
  pathCount: number;
  elapsedMs: number;
}

export type WizardMode = "auto" | "basic" | "advanced";

export type PaletteMode = "pick" | "flexible";

/**
 * Persistent palette UI state. Lives on projectStore so navigating away
 * and back keeps the user's swatches, sliders and locks intact.
 */
export interface PaletteUiState {
  /** Mode toggle at the top of the Palette page. */
  mode: PaletteMode;
  /** Target colour count (1..32). */
  k: number;
  sensitivity: "low" | "medium" | "high";
  antiAliasEngine: boolean;
  autoUpdate: boolean;
  /** Currently selected swatch index (for tools downstream). */
  selectedIndex: number | null;
}

export interface ProjectState {
  /** null = no project open. */
  path: string | null;
  /** null = unsaved project. Populated after first save or on load. */
  manifest: ProjectManifest | null;
  /** in-memory dirty flag — true if user changes are unsaved */
  dirty: boolean;
  source: {
    path: string | null;
    width: number;
    height: number;
  };
  wizardMode: WizardMode;
  palette: PaletteEntry[];
  paletteUi: PaletteUiState;
  segmentation: SegmentationState;
  segmentationUi: SegmentationUiState;
  smoothingUi: SmoothingUiState;
  vector: VectorState | null;
  layerStack: LayerStack;
  /** Re-renderable canonical SVG. Populated after vectorize. */
  svg: string | null;
}

const EMPTY: ProjectState = {
  path: null,
  manifest: null,
  dirty: false,
  source: { path: null, width: 0, height: 0 },
  wizardMode: "advanced",
  palette: [],
  paletteUi: {
    mode: "flexible",
    k: 8,
    sensitivity: "medium",
    antiAliasEngine: true,
    autoUpdate: false,
    selectedIndex: null,
  },
  segmentation: null,
  segmentationUi: {
    complexity: 50,
    minPixels: 8,
    aaRejection: "moderate",
    autoUpdate: false,
    showHeatmap: false,
    heatmapThreshold: 0,
    splitPct: 50,
    layers: { bitmap: true, segments: true, vector: true, paths: true },
  },
  smoothingUi: {
    smoothness: 6,
    numNodes: 2,
    detectCorners: true,
    useAa: true,
    autoUpdate: false,
    regionOverrides: {},
    selectedRegionId: null,
    showHeatmap: false,
    heatmapThreshold: 0,
  },
  vector: null,
  layerStack: { layers: [], activeId: null },
  svg: null,
};

const [project, setProject] = createStore<ProjectState>(EMPTY);

export { project, setProject, EMPTY as EMPTY_PROJECT };
