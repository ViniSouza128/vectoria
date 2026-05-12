import { Zap } from "lucide-solid";
import { commitDense, getDenseGrid } from "~/lib/editing";
import { setToolStore } from "~/stores/toolStore";
import { pushOp } from "~/stores/historyStore";
import type { Tool, PointerInfo, ToolContext } from "./types";
import type { DiffOp, PixelChange } from "./diff";
import { activePaintLabel } from "./activeColor";

/**
 * Zap: pick the 4-connected region under the cursor and split it in
 * half (vertical cut at the cursor x). The left side recolours to
 * the active palette index; the right side keeps its original colour.
 *
 * The hover preview (drawn by the canvas) shows the cut line so the
 * user knows where the split will land before they click.
 */

function mintId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function floodRegion(
  dense: Uint8Array,
  w: number,
  h: number,
  sx: number,
  sy: number,
): { pixels: Uint32Array; seedColor: number } {
  const seedIdx = sy * w + sx;
  const seed = dense[seedIdx]!;
  const visited = new Uint8Array(w * h);
  const stack: number[] = [seedIdx];
  visited[seedIdx] = 1;
  const out: number[] = [];
  while (stack.length > 0) {
    const i = stack.pop()!;
    if (dense[i] !== seed) continue;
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
  return { pixels: new Uint32Array(out), seedColor: seed };
}

export const zapTool: Tool = {
  id: "zap",
  label: "Zap (split + merge)",
  shortcut: "d",
  cursor: "crosshair",
  Icon: Zap,

  onPointerHover(p: PointerInfo, _ctx: ToolContext) {
    setToolStore("hover", { x: p.x, y: p.y });
  },

  onPointerDown(p: PointerInfo, _ctx: ToolContext) {
    const grid = getDenseGrid();
    if (!grid) return;
    const colour = activePaintLabel();
    const { pixels, seedColor } = floodRegion(grid.dense, grid.w, grid.h, p.x, p.y);
    if (pixels.length === 0 || colour === seedColor) return;
    const accum: PixelChange[] = [];
    for (let i = 0; i < pixels.length; i++) {
      const pi = pixels[i]!;
      const x = pi % grid.w;
      // Left half of the cut → new colour, right half → unchanged.
      if (x < p.x) {
        const prev = grid.dense[pi]!;
        if (prev !== colour) {
          accum.push({ x, y: (pi / grid.w) | 0, prev, next: colour });
          grid.dense[pi] = colour;
        }
      }
    }
    if (accum.length === 0) return;
    commitDense(grid.dense, grid.w, grid.h);
    pushOp({
      id: mintId(),
      area: "segmentation",
      label: `Zap (${accum.length} px)`,
      payload: { affectedPixels: accum } as DiffOp,
    });
  },

  onCancel() {
    setToolStore("hover", null);
  },
};
