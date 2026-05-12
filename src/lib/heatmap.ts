/**
 * Decode the confidence-heatmap PNG into a per-pixel `Uint8Array`
 * (grayscale 0..255). Cached by PNG-buffer reference so repeat callers
 * — overlay, tooltip, warning chip — share a single decode.
 */

interface Cached {
  width: number;
  height: number;
  data: Uint8Array;
}

const cache = new WeakMap<Uint8Array, Promise<Cached>>();

export function decodeHeatmap(png: Uint8Array): Promise<Cached> {
  const existing = cache.get(png);
  if (existing) return existing;
  const promise = (async () => {
    const blob = new Blob([new Uint8Array(png)], { type: "image/png" });
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadImage(url);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const ctx = off.getContext("2d");
      if (!ctx) throw new Error("2D context unavailable");
      ctx.drawImage(img, 0, 0);
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const data = new Uint8Array(w * h);
      for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4] ?? 0;
      return { width: w, height: h, data };
    } finally {
      URL.revokeObjectURL(url);
    }
  })();
  cache.set(png, promise);
  return promise;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

/** Sample the heatmap at image-space `(x, y)`. Returns null when the
 *  cache hasn't filled yet — callers should poll via `decodeHeatmap`. */
export function sampleSync(cached: Cached, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x >= cached.width || y >= cached.height) return null;
  return cached.data[y * cached.width + x] ?? null;
}

export function countBelowThreshold(cached: Cached, threshold: number): number {
  if (threshold <= 0) return 0;
  let count = 0;
  const data = cached.data;
  for (let i = 0; i < data.length; i++) {
    if ((data[i] ?? 0) < threshold) count++;
  }
  return count;
}
