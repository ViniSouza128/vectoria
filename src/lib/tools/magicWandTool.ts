import { Wand2 } from "lucide-solid";
import { getDenseGrid, commitDense } from "~/lib/editing";
import { setToolStore, toolStore, clearSelection } from "~/stores/toolStore";
import { project } from "~/stores/projectStore";
import { pushOp } from "~/stores/historyStore";
import type { Tool, PointerInfo, ToolContext } from "./types";
import type { DiffOp, PixelChange } from "./diff";

/**
 * Magic-wand selection (4-connected flood, Lab tolerance gate).
 * Selection lives in `toolStore.selection` as packed pixel indices.
 *
 * Operations on a live selection (driven from the page, not from here):
 *   - Arrow keys      → translate the mask
 *   - Delete          → recolour to palette[0] (treated as "background")
 *   - Recolour button → recolour to the current active palette index
 *   - Expand / Contract → 4-conn dilate / erode by one px
 */

function floodSelect(
  dense: Uint8Array,
  w: number,
  h: number,
  paletteLab: ReadonlyArray<readonly [number, number, number]>,
  sx: number,
  sy: number,
  tolerance: number,
): Uint32Array {
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return new Uint32Array(0);
  const seedIdx = sy * w + sx;
  const seed = dense[seedIdx]!;
  const tolSq = tolerance * tolerance;
  const seedLab = paletteLab[seed] ?? [0, 0, 0];
  const matches = (c: number): boolean => {
    if (c === seed) return true;
    if (tolerance === 0) return false;
    const lab = paletteLab[c];
    if (!lab) return false;
    const dl = seedLab[0] - lab[0];
    const da = seedLab[1] - lab[1];
    const db = seedLab[2] - lab[2];
    return dl * dl + da * da + db * db <= tolSq;
  };
  const visited = new Uint8Array(w * h);
  const stack: number[] = [seedIdx];
  visited[seedIdx] = 1;
  const out: number[] = [];
  while (stack.length > 0) {
    const i = stack.pop()!;
    if (!matches(dense[i]!)) continue;
    out.push(i);
    const x = i % w;
    if (x > 0 && !visited[i - 1]) {
      visited[i - 1] = 1;
      stack.push(i - 1);
    }
    if (x + 1 < w && !visited[i + 1]) {
      visited[i + 1] = 1;
      stack.push(i + 1);
    }
    if (i >= w && !visited[i - w]) {
      visited[i - w] = 1;
      stack.push(i - w);
    }
    if (i + w < dense.length && !visited[i + w]) {
      visited[i + w] = 1;
      stack.push(i + w);
    }
  }
  return new Uint32Array(out);
}

function bounds(pixels: Uint32Array, w: number) {
  if (pixels.length === 0) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i]!;
    const x = p % w;
    const y = (p / w) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

export const magicWandTool: Tool = {
  id: "wand",
  label: "Magic Wand",
  shortcut: "w",
  cursor: "crosshair",
  Icon: Wand2,

  onPointerDown(p: PointerInfo, _ctx: ToolContext) {
    const grid = getDenseGrid();
    if (!grid) return;
    const paletteLab = project.palette.map(
      (e) => e.lab as [number, number, number],
    );
    const pixels = floodSelect(grid.dense, grid.w, grid.h, paletteLab, p.x, p.y, toolStore.tolerance);
    if (pixels.length === 0) {
      clearSelection();
      return;
    }
    setToolStore("selection", {
      pixels,
      bounds: bounds(pixels, grid.w),
      width: grid.w,
      height: grid.h,
    });
  },
};

function mintId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Recolour every selected pixel to `color`. Caller commits + pushes. */
export function recolourSelection(color: number) {
  const sel = toolStore.selection;
  if (!sel.pixels || sel.pixels.length === 0) return;
  const grid = getDenseGrid();
  if (!grid || grid.w !== sel.width || grid.h !== sel.height) return;
  const accum: PixelChange[] = [];
  for (let i = 0; i < sel.pixels.length; i++) {
    const p = sel.pixels[i]!;
    const prev = grid.dense[p]!;
    if (prev !== color) {
      accum.push({ x: p % grid.w, y: (p / grid.w) | 0, prev, next: color });
      grid.dense[p] = color;
    }
  }
  if (accum.length === 0) return;
  commitDense(grid.dense, grid.w, grid.h);
  pushOp({
    id: mintId(),
    area: "segmentation",
    label: `Recolor selection (${accum.length} px)`,
    payload: { affectedPixels: accum } as DiffOp,
  });
}

/** Shift selection by (dx, dy). Mask-only — pixel CONTENTS don't move
 *  (a true floating-selection model is parked for V02). */
export function translateSelection(dx: number, dy: number) {
  const sel = toolStore.selection;
  if (!sel.pixels || !sel.bounds) return;
  const w = sel.width;
  const h = sel.height;
  const out = new Uint32Array(sel.pixels.length);
  let n = 0;
  for (let i = 0; i < sel.pixels.length; i++) {
    const p = sel.pixels[i]!;
    const x = (p % w) + dx;
    const y = ((p / w) | 0) + dy;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    out[n++] = y * w + x;
  }
  const shifted = out.subarray(0, n);
  const next = new Uint32Array(shifted);
  setToolStore("selection", {
    pixels: next,
    bounds: bounds(next, w),
    width: w,
    height: h,
  });
}

/** 4-conn morphological dilate (expand) or erode (contract) by 1 px. */
export function expandSelection(amount: number) {
  const sel = toolStore.selection;
  if (!sel.pixels || sel.pixels.length === 0) return;
  const w = sel.width;
  const h = sel.height;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < sel.pixels.length; i++) mask[sel.pixels[i]!] = 1;
  const steps = Math.abs(amount);
  const direction: 1 | -1 = amount >= 0 ? 1 : -1;
  for (let s = 0; s < steps; s++) {
    const next = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const here = mask[i] === 1;
        if (direction === 1) {
          if (here) {
            next[i] = 1;
          } else if (
            (x > 0 && mask[i - 1] === 1) ||
            (x + 1 < w && mask[i + 1] === 1) ||
            (y > 0 && mask[i - w] === 1) ||
            (y + 1 < h && mask[i + w] === 1)
          ) {
            next[i] = 1;
          }
        } else if (here) {
          const allInside =
            x > 0 && x + 1 < w && y > 0 && y + 1 < h &&
            mask[i - 1] === 1 &&
            mask[i + 1] === 1 &&
            mask[i - w] === 1 &&
            mask[i + w] === 1;
          if (allInside) next[i] = 1;
        }
      }
    }
    mask.set(next);
  }
  const collected: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i] === 1) collected.push(i);
  const pixels = new Uint32Array(collected);
  setToolStore("selection", {
    pixels,
    bounds: bounds(pixels, w),
    width: w,
    height: h,
  });
}
