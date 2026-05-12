import { createStore } from "solid-js/store";
import type { VectorTool } from "~/lib/tools-vector/types";

export interface VectorSelectionBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Style snapshot used by the eyedropper. Stored as plain JSON so it
 *  round-trips through the Solid store; rehydrated into a
 *  `paper.Style` at apply time. */
export interface ClipboardStyle {
  fillColor: string | null;
  strokeColor: string | null;
  strokeWidth: number;
  strokeCap: string;
  strokeJoin: string;
  dashArray: number[] | null;
  opacity: number;
}

export interface VectorToolState {
  activeToolId: string | null;
  registry: Record<string, VectorTool>;
  selectionCount: number;
  selectionBounds: VectorSelectionBounds | null;
  /** Pointer position in project (image) coords, for the bottom-bar
   *  status line. Updated by every tool's onMouseMove. */
  cursor: { x: number; y: number } | null;

  // Shape-tool options (top-bar contextual strip).
  rectCornerRadius: number;
  starPoints: number;
  starInnerRatio: number;
  polygonSides: number;

  /** Most-recently sampled style, populated by the eyedropper. */
  clipboardStyle: ClipboardStyle | null;

  /** "Align to" reference used by the Align / Distribute panel. */
  alignTo: "selection" | "key" | "artboard";
}

const [vectorToolStore, setVectorToolStore] = createStore<VectorToolState>({
  activeToolId: null,
  registry: {},
  selectionCount: 0,
  selectionBounds: null,
  cursor: null,
  rectCornerRadius: 0,
  starPoints: 5,
  starInnerRatio: 0.5,
  polygonSides: 6,
  clipboardStyle: null,
  alignTo: "selection",
});

export function registerVectorTool(tool: VectorTool) {
  setVectorToolStore("registry", (r) => ({ ...r, [tool.id]: tool }));
  if (vectorToolStore.activeToolId === null) {
    setVectorToolStore("activeToolId", tool.id);
  }
}

export function setActiveVectorTool(id: string | null) {
  setVectorToolStore("activeToolId", id);
}

export function listVectorTools(): VectorTool[] {
  return Object.values(vectorToolStore.registry);
}

export { vectorToolStore, setVectorToolStore };
