import { createEffect, type Component } from "solid-js";
import { decodeHeatmap } from "~/lib/heatmap";

interface Props {
  /** PNG-encoded grayscale confidence map (0 = ambiguous, 255 = confident). */
  pngBytes: Uint8Array;
  /** Overall opacity for the heatmap layer (0..1). */
  opacity?: number;
  /** When `> 0`, pixels with a gap below this byte value tint solid
   *  red instead of the jet ramp. 0 disables the threshold. */
  threshold?: number;
  class?: string;
  style?: Record<string, string>;
}

/**
 * Decodes a grayscale confidence PNG and recolours it with a jet
 * (blue→cyan→yellow→red) ramp, with an optional red highlight for
 * pixels below `threshold`. PNG decode is shared with hover / warning
 * code paths via `lib/heatmap.ts::decodeHeatmap`.
 */
export const ConfidenceHeatmap: Component<Props> = (props) => {
  let canvas: HTMLCanvasElement | undefined;

  createEffect(() => {
    if (!canvas) return;
    const png = props.pngBytes;
    if (!png || png.length === 0) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }
    const opacity = props.opacity ?? 0.85;
    const threshold = props.threshold ?? 0;
    void decodeHeatmap(png).then((cached) => {
      if (!canvas) return;
      canvas.width = cached.width;
      canvas.height = cached.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dst = ctx.createImageData(cached.width, cached.height);
      const lut = lutFor(opacity, threshold);
      const data = cached.data;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] ?? 0) * 4;
        const p = i * 4;
        dst.data[p] = lut[v] ?? 0;
        dst.data[p + 1] = lut[v + 1] ?? 0;
        dst.data[p + 2] = lut[v + 2] ?? 0;
        dst.data[p + 3] = lut[v + 3] ?? 0;
      }
      ctx.putImageData(dst, 0, 0);
    });
  });

  return <canvas ref={canvas} class={props.class} style={props.style} />;
};

/** Build a 256-entry RGBA LUT. Pixels under `threshold` snap to red
 *  (warmest tone, full saturation) so problem areas stand out from the
 *  normal blue→red jet ramp. */
function lutFor(opacity: number, threshold: number): Uint8Array {
  const lut = new Uint8Array(256 * 4);
  const alpha = Math.round(Math.max(0, Math.min(1, opacity)) * 255);
  const flagAlpha = Math.min(255, Math.round(alpha * 1.1));
  for (let i = 0; i < 256; i++) {
    if (threshold > 0 && i < threshold) {
      lut[i * 4] = 220;
      lut[i * 4 + 1] = 30;
      lut[i * 4 + 2] = 30;
      lut[i * 4 + 3] = flagAlpha;
      continue;
    }
    const t = 1 - i / 255;
    lut[i * 4] = clampByte(1.5 - Math.abs(4 * t - 3));
    lut[i * 4 + 1] = clampByte(1.5 - Math.abs(4 * t - 2));
    lut[i * 4 + 2] = clampByte(1.5 - Math.abs(4 * t - 1));
    lut[i * 4 + 3] = alpha;
  }
  return lut;
}

function clampByte(v: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * 255);
}
