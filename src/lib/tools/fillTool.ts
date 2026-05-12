import { PaintBucket } from "lucide-solid";
import { commitDense, getDenseGrid } from "~/lib/editing";
import { toolStore } from "~/stores/toolStore";
import { project } from "~/stores/projectStore";
import { pushOp } from "~/stores/historyStore";
import type { Tool, ToolContext, PointerInfo } from "./types";
import type { DiffOp, PixelChange } from "./diff";
import { activePaintLabel } from "./activeColor";

/** 4-connected flood fill with Lab-tolerance gate. Stack-based to avoid
 *  recursion-depth blowups on large regions. */
function flood(
  dense: Uint8Array,
  w: number,
  h: number,
  sx: number,
  sy: number,
  color: number,
  tolerance: number,
  paletteLab: ReadonlyArray<readonly [number, number, number]>,
  accum: PixelChange[],
) {
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;
  const seedIdx = sy * w + sx;
  const seed = dense[seedIdx]!;
  if (seed === color) return;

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
  visited[seedIdx] = 1;
  // Stack of packed indices (avoids Array<{x,y}> garbage).
  const stack: number[] = [seedIdx];
  while (stack.length > 0) {
    const i = stack.pop()!;
    const prev = dense[i]!;
    if (!matches(prev)) continue;
    if (prev !== color) {
      const x = i % w;
      const y = (i / w) | 0;
      accum.push({ x, y, prev, next: color });
      dense[i] = color;
    }
    // Push neighbours.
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
}

const fillTool: Tool = {
  id: "fill",
  label: "Fill",
  shortcut: "f",
  cursor: "crosshair",
  Icon: PaintBucket,

  onPointerDown(p: PointerInfo, _ctx: ToolContext) {
    const grid = getDenseGrid();
    if (!grid) return;
    const color = activePaintLabel();
    const paletteLab: ReadonlyArray<readonly [number, number, number]> = project.palette.map(
      (e) => e.lab as [number, number, number],
    );
    const accum: PixelChange[] = [];
    flood(grid.dense, grid.w, grid.h, p.x, p.y, color, toolStore.tolerance, paletteLab, accum);
    if (accum.length === 0) return;
    commitDense(grid.dense, grid.w, grid.h);
    const diff: DiffOp = { affectedPixels: accum };
    pushOp({
      id: makeOpId(),
      area: "segmentation",
      label: `Fill (${accum.length} px)`,
      payload: diff,
    });
  },
};

function makeOpId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export { fillTool };
