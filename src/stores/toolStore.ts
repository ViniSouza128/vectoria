import { createStore } from "solid-js/store";
import type { Tool } from "~/lib/tools/types";

/**
 * Edit-Segmentation tool state. The registry is populated by
 * `~/lib/tools/register.ts` at module load — components only set
 * `activeToolId` and read the registry by id.
 */

export type PreviewKind = "line" | "rect" | "ellipse" | "ring" | "star" | "polygon" | "zap";

export interface ShapePreview {
  kind: PreviewKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Snapshot of the modifier keys when the preview was last updated. */
  shift: boolean;
}

export interface SelectionState {
  /** Packed pixel indices (y * w + x). null = empty selection. */
  pixels: Uint32Array | null;
  /** Bounding box in image space (inclusive). null when empty. */
  bounds: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Image dimensions the selection was captured in — invalidated when
   *  the segmentation grid is resized. */
  width: number;
  height: number;
}

export interface ToolState {
  activeToolId: string | null;
  brushSize: number;
  tolerance: number;
  useAntiAlias: boolean;
  layersPanelOpen: boolean;
  registry: Record<string, Tool>;

  // Shape tool parameters
  lineThickness: number;
  rectFilled: boolean;
  ellipseFilled: boolean;
  starPoints: number;
  starInnerRatio: number;
  polygonSides: number;

  // Live preview during drag — read by Canvas, written by shape tools.
  preview: ShapePreview | null;

  // Magic-wand selection state.
  selection: SelectionState;
  /** Hover position in image space (Zap preview only). null = pointer
   *  outside canvas. */
  hover: { x: number; y: number } | null;
}

const [toolStore, setToolStore] = createStore<ToolState>({
  activeToolId: null,
  brushSize: 4,
  tolerance: 8,
  useAntiAlias: true,
  layersPanelOpen: true,
  registry: {},

  lineThickness: 1,
  rectFilled: true,
  ellipseFilled: true,
  starPoints: 5,
  starInnerRatio: 0.5,
  polygonSides: 6,

  preview: null,
  selection: { pixels: null, bounds: null, width: 0, height: 0 },
  hover: null,
});

export function registerTool(tool: Tool) {
  setToolStore("registry", (r) => ({ ...r, [tool.id]: tool }));
  if (toolStore.activeToolId === null) {
    setToolStore("activeToolId", tool.id);
  }
}

export function setActiveTool(id: string | null) {
  // Cancel any in-flight drag/preview when switching tools.
  if (toolStore.preview) setToolStore("preview", null);
  setToolStore("activeToolId", id);
}

export function listTools(): Tool[] {
  return Object.values(toolStore.registry);
}

export function clearSelection() {
  setToolStore("selection", { pixels: null, bounds: null, width: 0, height: 0 });
}

export { toolStore, setToolStore };
