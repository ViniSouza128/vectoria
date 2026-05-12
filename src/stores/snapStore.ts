import { createStore } from "solid-js/store";

/**
 * Snap-target toggles consulted by `lib/vectorSnap.ts`. Threshold is
 * in screen pixels — `snapPoint` divides by `view.zoom` so the snap
 * range stays visually constant as the user zooms.
 */
export interface SnapState {
  toGuides: boolean;
  toGrid: boolean;
  toAnchors: boolean;
  toEdges: boolean;
  thresholdPx: number;
}

const [snapStore, setSnapStore] = createStore<SnapState>({
  toGuides: true,
  toGrid: false,
  toAnchors: true,
  toEdges: true,
  thresholdPx: 8,
});

export { snapStore, setSnapStore };
