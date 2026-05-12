import { project, setProject } from "~/stores/projectStore";
import type { SegmentationResult } from "~/lib/ipc";

/**
 * Edit-time bridge between the RLE-compressed `project.segmentation`
 * and the dense `Uint8Array` that pencil / fill / wand tools want.
 *
 * Cache strategy: keep one decoded grid alive, keyed by the RLE buffer
 * reference. Solid stores swap the buffer on any mutation, so the
 * pointer comparison is a safe invalidation signal.
 *
 * Re-encoding back to RLE on `commitDense` reuses the existing wire
 * format (pairs of `u32 label, u32 run`, little-endian).
 */

interface DenseCache {
  rleRef: Uint8Array;
  dense: Uint8Array;
  w: number;
  h: number;
}

let cache: DenseCache | null = null;

export function getDenseGrid(): DenseCache | null {
  const seg = project.segmentation;
  if (!seg) return null;
  if (cache && cache.rleRef === seg.rle_bytes) return cache;
  cache = {
    rleRef: seg.rle_bytes,
    dense: rleToDense(seg.rle_bytes, seg.width, seg.height),
    w: seg.width,
    h: seg.height,
  };
  return cache;
}

export function commitDense(dense: Uint8Array, w: number, h: number) {
  const rle = denseToRle(dense);
  const seg = project.segmentation;
  if (!seg) return;
  const next: SegmentationResult = { ...seg, rle_bytes: rle };
  setProject("segmentation", next);
  cache = { rleRef: rle, dense, w, h };
  setProject("dirty", true);
}

export function rleToDense(rle: Uint8Array, w: number, h: number): Uint8Array {
  const dense = new Uint8Array(w * h);
  const view = new DataView(rle.buffer, rle.byteOffset, rle.byteLength);
  let pixel = 0;
  for (let off = 0; off + 8 <= view.byteLength && pixel < dense.length; off += 8) {
    const label = view.getUint32(off, true);
    const run = view.getUint32(off + 4, true);
    const end = Math.min(pixel + run, dense.length);
    dense.fill(label & 0xff, pixel, end);
    pixel = end;
  }
  return dense;
}

export function denseToRle(dense: Uint8Array): Uint8Array {
  if (dense.length === 0) return new Uint8Array(0);
  let runs = 1;
  for (let i = 1; i < dense.length; i++) {
    if (dense[i] !== dense[i - 1]) runs++;
  }
  const buf = new ArrayBuffer(runs * 8);
  const view = new DataView(buf);
  let cur = dense[0]!;
  let runLen = 1;
  let off = 0;
  for (let i = 1; i < dense.length; i++) {
    const v = dense[i]!;
    if (v === cur) {
      runLen++;
    } else {
      view.setUint32(off, cur, true);
      view.setUint32(off + 4, runLen, true);
      off += 8;
      cur = v;
      runLen = 1;
    }
  }
  view.setUint32(off, cur, true);
  view.setUint32(off + 4, runLen, true);
  return new Uint8Array(buf);
}

export function sample(x: number, y: number): number | null {
  const g = getDenseGrid();
  if (!g) return null;
  if (x < 0 || y < 0 || x >= g.w || y >= g.h) return null;
  return g.dense[y * g.w + x] ?? null;
}
