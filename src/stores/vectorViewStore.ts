import { createStore } from "solid-js/store";

/**
 * View-level state for the Vector Editor — toggles for the visual
 * overlays (Rulers / Grid / Outline mode) and the per-project guide
 * configuration. The paper.js scope itself stays single-source-of-
 * truth for actual item state; this store holds *display* state.
 *
 * `viewTick` is a generation counter — VectorCanvas bumps it on
 * every wheel / pan / fit so reactive consumers (the Rulers and
 * cursor-coord readout) re-render in lock-step.
 */
export interface VectorViewState {
  rulers: boolean;
  grid: boolean;
  gridSize: number;
  gridMajorEvery: number;
  outlineMode: boolean;
  guidesVisible: boolean;
  guidesLocked: boolean;
  smartGuides: boolean;
  viewTick: number;
}

const [vectorViewStore, setVectorViewStore] = createStore<VectorViewState>({
  rulers: true,
  grid: false,
  gridSize: 8,
  gridMajorEvery: 5,
  outlineMode: false,
  guidesVisible: true,
  guidesLocked: false,
  smartGuides: true,
  viewTick: 0,
});

export function bumpViewTick() {
  setVectorViewStore("viewTick", (n) => (n + 1) & 0xffff_ffff);
}

export { vectorViewStore, setVectorViewStore };
