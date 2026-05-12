import { createStore } from "solid-js/store";

/**
 * Per-area undo/redo stacks. Each area (Edit Segmentation, Vector Editor,
 * Path Smoothing) keeps its own stack so undoing in one area never affects
 * another.
 *
 * Phase 0 ships only the shape and a no-op API; real op recording lands
 * with each editing page.
 */
export type HistoryArea = "segmentation" | "vector" | "smoothing";

export interface HistoryOp {
  id: string;
  area: HistoryArea;
  /** Human-readable summary, shown in the undo tooltip. */
  label: string;
  /** Opaque payload — interpretation lives in the area's reducer. */
  payload: unknown;
}

interface HistoryState {
  segmentation: { past: HistoryOp[]; future: HistoryOp[] };
  vector: { past: HistoryOp[]; future: HistoryOp[] };
  smoothing: { past: HistoryOp[]; future: HistoryOp[] };
}

const empty = (): HistoryState => ({
  segmentation: { past: [], future: [] },
  vector: { past: [], future: [] },
  smoothing: { past: [], future: [] },
});

const [history, setHistory] = createStore<HistoryState>(empty());

export const canUndo = (area: HistoryArea) => history[area].past.length > 0;
export const canRedo = (area: HistoryArea) => history[area].future.length > 0;

export function pushOp(op: HistoryOp) {
  setHistory(op.area, "past", (past) => [...past, op]);
  setHistory(op.area, "future", []);
}

export function undo(area: HistoryArea): HistoryOp | null {
  const top = history[area].past[history[area].past.length - 1];
  if (!top) return null;
  setHistory(area, "past", (past) => past.slice(0, -1));
  setHistory(area, "future", (future) => [top, ...future]);
  return top;
}

export function redo(area: HistoryArea): HistoryOp | null {
  const top = history[area].future[0];
  if (!top) return null;
  setHistory(area, "future", (future) => future.slice(1));
  setHistory(area, "past", (past) => [...past, top]);
  return top;
}

export { history };
