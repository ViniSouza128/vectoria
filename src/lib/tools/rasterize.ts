import type { PixelChange } from "./diff";

/**
 * Shared raster primitives for shape tools. All operate on a dense
 * `Uint8Array` palette-index grid and accumulate per-pixel changes
 * into `accum` (skips no-ops so the diff stays tight).
 *
 * Coordinates are integer pixel offsets in image space.
 */

export function setPixel(
  dense: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
  color: number,
  accum: PixelChange[],
) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = y * w + x;
  const prev = dense[i]!;
  if (prev !== color) {
    accum.push({ x, y, prev, next: color });
    dense[i] = color;
  }
}

function stampDisc(
  dense: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  r: number,
  color: number,
  accum: PixelChange[],
) {
  if (r <= 0) {
    setPixel(dense, w, h, cx, cy, color, accum);
    return;
  }
  const rSq = r * r;
  for (let dy = -r; dy <= r; dy++) {
    const dySq = dy * dy;
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dySq > rSq) continue;
      setPixel(dense, w, h, cx + dx, cy + dy, color, accum);
    }
  }
}

export function bresenhamLine(
  dense: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: number,
  accum: PixelChange[],
) {
  const r = Math.max(0, Math.floor(thickness / 2));
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  // Bresenham — paint discs along the line so thickness > 1 fills cleanly.
  for (;;) {
    stampDisc(dense, w, h, cx, cy, r, color, accum);
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      cx += sx;
    }
    if (e2 <= dx) {
      err += dx;
      cy += sy;
    }
  }
}

export function rasterizeRect(
  dense: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: number,
  filled: boolean,
  accum: PixelChange[],
) {
  const xMin = Math.min(x0, x1);
  const xMax = Math.max(x0, x1);
  const yMin = Math.min(y0, y1);
  const yMax = Math.max(y0, y1);
  if (filled) {
    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        setPixel(dense, w, h, x, y, color, accum);
      }
    }
    return;
  }
  for (let x = xMin; x <= xMax; x++) {
    setPixel(dense, w, h, x, yMin, color, accum);
    setPixel(dense, w, h, x, yMax, color, accum);
  }
  for (let y = yMin + 1; y < yMax; y++) {
    setPixel(dense, w, h, xMin, y, color, accum);
    setPixel(dense, w, h, xMax, y, color, accum);
  }
}

export function rasterizeEllipse(
  dense: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: number,
  filled: boolean,
  accum: PixelChange[],
) {
  if (rx <= 0 || ry <= 0) return;
  if (filled) {
    for (let y = -ry; y <= ry; y++) {
      const yy = y / ry;
      const xSpan = Math.floor(rx * Math.sqrt(Math.max(0, 1 - yy * yy)));
      for (let x = -xSpan; x <= xSpan; x++) {
        setPixel(dense, w, h, cx + x, cy + y, color, accum);
      }
    }
    return;
  }
  // Hollow outline: parametric trace with enough samples to avoid gaps.
  const steps = Math.max(8, Math.max(rx, ry) * 8);
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = Math.round(cx + rx * Math.cos(t));
    const y = Math.round(cy + ry * Math.sin(t));
    setPixel(dense, w, h, x, y, color, accum);
  }
}

export function rasterizeRing(
  dense: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  color: number,
  accum: PixelChange[],
) {
  if (outer <= 0) return;
  const outSq = outer * outer;
  const inSq = Math.max(0, inner) ** 2;
  for (let y = -outer; y <= outer; y++) {
    const yy = y * y;
    for (let x = -outer; x <= outer; x++) {
      const d = x * x + yy;
      if (d <= outSq && d >= inSq) {
        setPixel(dense, w, h, cx + x, cy + y, color, accum);
      }
    }
  }
}

function fillPolygon(
  dense: Uint8Array,
  w: number,
  h: number,
  verts: ReadonlyArray<readonly [number, number]>,
  color: number,
  accum: PixelChange[],
) {
  if (verts.length < 3) return;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const v of verts) {
    if (v[1] < yMin) yMin = v[1];
    if (v[1] > yMax) yMax = v[1];
  }
  const y0 = Math.max(0, Math.floor(yMin));
  const y1 = Math.min(h - 1, Math.ceil(yMax));
  for (let y = y0; y <= y1; y++) {
    const xs: number[] = [];
    for (let i = 0; i < verts.length; i++) {
      const [ax, ay] = verts[i]!;
      const [bx, by] = verts[(i + 1) % verts.length]!;
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        const t = (y - ay) / (by - ay);
        xs.push(ax + t * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = Math.max(0, Math.floor(xs[i]!));
      const xb = Math.min(w - 1, Math.ceil(xs[i + 1]!));
      for (let x = xa; x <= xb; x++) {
        setPixel(dense, w, h, x, y, color, accum);
      }
    }
  }
}

export function rasterizeStar(
  dense: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  points: number,
  rotation: number,
  color: number,
  accum: PixelChange[],
) {
  if (outer <= 0 || points < 3) return;
  const verts: Array<readonly [number, number]> = [];
  const step = Math.PI / points;
  const start = rotation - Math.PI / 2;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : Math.max(0, inner);
    const a = start + i * step;
    verts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  fillPolygon(dense, w, h, verts, color, accum);
}

export function rasterizePolygon(
  dense: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotation: number,
  color: number,
  accum: PixelChange[],
) {
  if (radius <= 0 || sides < 3) return;
  const verts: Array<readonly [number, number]> = [];
  const start = rotation - Math.PI / 2;
  const step = (Math.PI * 2) / sides;
  for (let i = 0; i < sides; i++) {
    const a = start + i * step;
    verts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
  }
  fillPolygon(dense, w, h, verts, color, accum);
}

// === Drag-to-shape constraint helpers ======================================

/** Snap (x1,y1) so the (x0→x1) vector lies on a 15° angle. */
export function snapLine15(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { x: number; y: number } {
  const dx = x1 - x0;
  const dy = y1 - y0;
  if (dx === 0 && dy === 0) return { x: x1, y: y1 };
  const r = Math.hypot(dx, dy);
  const a = Math.atan2(dy, dx);
  const snapped = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
  return {
    x: Math.round(x0 + r * Math.cos(snapped)),
    y: Math.round(y0 + r * Math.sin(snapped)),
  };
}

/** Equalise rect to a square anchored at (x0,y0). */
export function makeSquare(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { x: number; y: number } {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const m = Math.min(Math.abs(dx), Math.abs(dy));
  return {
    x: x0 + Math.sign(dx) * m,
    y: y0 + Math.sign(dy) * m,
  };
}
