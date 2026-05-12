import { createEffect, type Component } from "solid-js";
import type { PaletteEntry } from "~/lib/ipc";

interface Props {
  /** RLE bytes: sequence of (u32 label, u32 run) little-endian. */
  rle: Uint8Array;
  palette: PaletteEntry[];
  width: number;
  height: number;
  class?: string;
  style?: Record<string, string>;
}

/**
 * Renders an RLE-encoded region map onto a <canvas>. Each run's `label`
 * is treated as a palette index — its RGB triple paints the corresponding
 * pixels. Out-of-range labels render transparent (used for the
 * `TRANSPARENT` sentinel = 255).
 */
export const SegmentationOverlay: Component<Props> = (props) => {
  let canvas: HTMLCanvasElement | undefined;

  createEffect(() => {
    if (!canvas) return;
    const { rle, palette, width, height } = props;
    if (!width || !height) return;

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // LUT defaults to all-zero (alpha 0 = transparent) so out-of-range
    // labels and entries flagged `transparent` render through. The
    // dense grid uses the sentinel 255 (TRANSPARENT_LABEL) for pixels
    // the user erased via the Transparent swatch — that bucket is
    // never populated below, so it inherits the transparent fallback.
    const lut = new Uint8Array(256 * 4);
    for (let i = 0; i < palette.length && i < 255; i++) {
      const entry = palette[i];
      if (!entry || entry.kind === "transparent") continue;
      const [r, g, b] = entry.rgb;
      lut[i * 4] = r;
      lut[i * 4 + 1] = g;
      lut[i * 4 + 2] = b;
      lut[i * 4 + 3] = 255;
    }

    const image = ctx.createImageData(width, height);
    const data = image.data;
    const view = new DataView(rle.buffer, rle.byteOffset, rle.byteLength);
    let pixel = 0;
    const total = width * height;
    for (let off = 0; off + 8 <= view.byteLength && pixel < total; off += 8) {
      const lbl = view.getUint32(off, true);
      const run = view.getUint32(off + 4, true);
      const l4 = (lbl & 0xff) * 4;
      const r = lut[l4] ?? 0;
      const g = lut[l4 + 1] ?? 0;
      const b = lut[l4 + 2] ?? 0;
      const a = lut[l4 + 3] ?? 0;
      const end = Math.min(pixel + run, total);
      for (let i = pixel; i < end; i++) {
        const p = i * 4;
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = a;
      }
      pixel = end;
    }
    ctx.putImageData(image, 0, 0);
  });

  // image-rendering: pixelated mantém as bordas serrilhadas quando o
  // canvas é escalado por CSS (object-fit/zoom-pan). Sem isso, o
  // navegador interpola e cria a aparência "embaçada" que o usuário
  // viu — diferente do Vector Magic, que mostra pixels perfeitos.
  return (
    <canvas
      ref={canvas}
      class={props.class}
      style={{ "image-rendering": "pixelated", ...(props.style ?? {}) }}
    />
  );
};
