/**
 * Mirrors `core::segmentation::edits::DiffOp` on the wire. Each entry
 * captures one pixel's before/after — invert by swapping `prev` and
 * `next` so undo is a free traversal.
 */
export interface PixelChange {
  x: number;
  y: number;
  prev: number;
  next: number;
}

export interface DiffOp {
  affectedPixels: PixelChange[];
}

export function invertDiff(diff: DiffOp): DiffOp {
  return {
    affectedPixels: diff.affectedPixels.map((p) => ({
      x: p.x,
      y: p.y,
      prev: p.next,
      next: p.prev,
    })),
  };
}

export function applyDiff(dense: Uint8Array, w: number, diff: DiffOp, forward: boolean) {
  for (const p of diff.affectedPixels) {
    const i = p.y * w + p.x;
    if (i >= 0 && i < dense.length) {
      dense[i] = (forward ? p.next : p.prev) & 0xff;
    }
  }
}
