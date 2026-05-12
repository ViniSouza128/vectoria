import type { Component } from "solid-js";
import { setToolStore, toolStore } from "~/stores/toolStore";
import type { PreviewKind, ShapePreview } from "~/stores/toolStore";
import { commitDense, getDenseGrid } from "~/lib/editing";
import { pushOp } from "~/stores/historyStore";
import type { Tool, PointerInfo, ToolContext } from "./types";
import type { DiffOp, PixelChange } from "./diff";
import { activePaintLabel } from "./activeColor";

/**
 * Click-and-drag shape tools share 95 % of their wiring: capture
 * pointer, stream preview, rasterise on release, push to history.
 * `makeShapeTool` is the single source of truth for that flow — each
 * shape supplies only its raster function (and its icon / label).
 */

export interface ShapeFactoryOpts {
  id: string;
  label: string;
  shortcut: string;
  Icon: Component<{ size?: number }>;
  kind: PreviewKind;
  /** Mutates `dense` and accumulates per-pixel deltas. The `preview`
   *  payload is whatever the user drew (already shift-resolved on the
   *  tool side if needed; raster is purely geometric). */
  rasterize: (
    dense: Uint8Array,
    w: number,
    h: number,
    preview: ShapePreview,
    color: number,
    accum: PixelChange[],
  ) => void;
  /** Optional pre-commit transform (e.g. Shift snap for line). */
  resolve?: (p: ShapePreview) => ShapePreview;
}

function mintId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function makeShapeTool(opts: ShapeFactoryOpts): Tool {
  return {
    id: opts.id,
    label: opts.label,
    shortcut: opts.shortcut,
    cursor: "crosshair",
    Icon: opts.Icon,

    onPointerDown(p: PointerInfo, _ctx: ToolContext) {
      const preview: ShapePreview = {
        kind: opts.kind,
        x0: p.x,
        y0: p.y,
        x1: p.x,
        y1: p.y,
        shift: p.shiftKey,
      };
      setToolStore("preview", preview);
    },

    onPointerMove(p: PointerInfo, _ctx: ToolContext) {
      const cur = toolStore.preview;
      if (!cur || cur.kind !== opts.kind) return;
      setToolStore("preview", { ...cur, x1: p.x, y1: p.y, shift: p.shiftKey });
    },

    onPointerUp(p: PointerInfo, _ctx: ToolContext) {
      const cur = toolStore.preview;
      if (!cur || cur.kind !== opts.kind) return;
      let final: ShapePreview = { ...cur, x1: p.x, y1: p.y, shift: p.shiftKey };
      if (opts.resolve) final = opts.resolve(final);
      setToolStore("preview", null);

      const grid = getDenseGrid();
      if (!grid) return;
      const color = activePaintLabel();
      const accum: PixelChange[] = [];
      opts.rasterize(grid.dense, grid.w, grid.h, final, color, accum);
      if (accum.length === 0) return;
      commitDense(grid.dense, grid.w, grid.h);
      pushOp({
        id: mintId(),
        area: "segmentation",
        label: `${opts.label} (${accum.length} px)`,
        payload: { affectedPixels: accum } as DiffOp,
      });
    },

    onCancel() {
      setToolStore("preview", null);
    },
  };
}
