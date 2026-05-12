import { Pencil } from "lucide-solid";
import { commitDense, getDenseGrid } from "~/lib/editing";
import { toolStore } from "~/stores/toolStore";
import { pushOp } from "~/stores/historyStore";
import type { Tool, ToolContext, PointerInfo } from "./types";
import type { DiffOp, PixelChange } from "./diff";
import { activePaintLabel } from "./activeColor";

interface StrokeState {
  diff: PixelChange[];
  lastX: number;
  lastY: number;
}

let stroke: StrokeState | null = null;

function paintDisc(dense: Uint8Array, w: number, h: number, cx: number, cy: number, brushSize: number, color: number, accum: PixelChange[]) {
  const r = Math.max(1, Math.floor(brushSize / 2));
  const rSq = r * r;
  const x0 = Math.max(0, cx - r);
  const x1 = Math.min(w - 1, cx + r);
  const y0 = Math.max(0, cy - r);
  const y1 = Math.min(h - 1, cy + r);
  for (let py = y0; py <= y1; py++) {
    const dy = py - cy;
    const dySq = dy * dy;
    for (let px = x0; px <= x1; px++) {
      const dx = px - cx;
      if (dx * dx + dySq > rSq) continue;
      const i = py * w + px;
      const prev = dense[i]!;
      if (prev !== color) {
        accum.push({ x: px, y: py, prev, next: color });
        dense[i] = color;
      }
    }
  }
}

/** Bresenham-ish line stamp: paint discs at every integer coord between
 *  the previous and current pointer position so a fast drag doesn't
 *  leave gaps between brush impressions. */
function paintLine(
  dense: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  brushSize: number,
  color: number,
  accum: PixelChange[],
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) {
    paintDisc(dense, w, h, x1, y1, brushSize, color, accum);
    return;
  }
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const px = Math.round(x0 + dx * t);
    const py = Math.round(y0 + dy * t);
    paintDisc(dense, w, h, px, py, brushSize, color, accum);
  }
}

const pencilTool: Tool = {
  id: "pencil",
  label: "Pencil",
  shortcut: "x",
  cursor: "crosshair",
  Icon: Pencil,

  onPointerDown(p: PointerInfo, _ctx: ToolContext) {
    const grid = getDenseGrid();
    if (!grid) return;
    const color = activePaintLabel();
    stroke = { diff: [], lastX: p.x, lastY: p.y };
    paintDisc(grid.dense, grid.w, grid.h, p.x, p.y, toolStore.brushSize, color, stroke.diff);
  },

  onPointerMove(p: PointerInfo, _ctx: ToolContext) {
    if (!stroke) return;
    const grid = getDenseGrid();
    if (!grid) return;
    const color = activePaintLabel();
    paintLine(
      grid.dense,
      grid.w,
      grid.h,
      stroke.lastX,
      stroke.lastY,
      p.x,
      p.y,
      toolStore.brushSize,
      color,
      stroke.diff,
    );
    stroke.lastX = p.x;
    stroke.lastY = p.y;
  },

  onPointerUp(_p: PointerInfo, _ctx: ToolContext) {
    if (!stroke) return;
    const grid = getDenseGrid();
    if (grid && stroke.diff.length > 0) {
      commitDense(grid.dense, grid.w, grid.h);
      const diff: DiffOp = { affectedPixels: stroke.diff };
      pushOp({
        id: makeOpId(),
        area: "segmentation",
        label: `Pencil (${stroke.diff.length} px)`,
        payload: diff,
      });
    }
    stroke = null;
  },
};

function makeOpId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export { pencilTool };
