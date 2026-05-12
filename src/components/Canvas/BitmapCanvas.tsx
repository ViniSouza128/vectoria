import { createSignal, onMount, onCleanup, createEffect, type Component } from "solid-js";
import { Maximize2 } from "lucide-solid";
import type { PaletteEntry } from "~/lib/ipc";

interface Props {
  /** Webview-safe URL (from convertFileSrc) or http(s) URL. */
  src: string;
  /** Source image natural dimensions. Used for fit-to-screen. */
  width: number;
  height: number;
  /** Visual class (background, border, etc). */
  class?: string;
  /**
   * Se fornecido, mapeia cada pixel da fonte pra cor mais próxima da
   * paleta e renderiza esse bitmap quantizado em vez do `<img>` cru.
   * Resultado: bordas pixel-perfect, sem artefatos de JPG/AA — igual
   * ao preview do Vector Magic.
   */
  palette?: PaletteEntry[];
}

const MIN_SCALE = 0.05;
const MAX_SCALE = 32;

/**
 * Img-based zoom-pan canvas. Phase 1.1 quality: handles wheel zoom centered
 * on the cursor, drag-to-pan with mouse, hold-Space pan, double-click to
 * fit-to-screen. Phase 2+ replaces the <img> with WebGL2 + OffscreenCanvas
 * to keep 60fps at 4096².
 */
export const BitmapCanvas: Component<Props> = (props) => {
  let viewport!: HTMLDivElement;

  const [scale, setScale] = createSignal(1);
  const [tx, setTx] = createSignal(0);
  const [ty, setTy] = createSignal(0);
  const [panning, setPanning] = createSignal(false);
  const [spaceHeld, setSpaceHeld] = createSignal(false);
  let dragStart: { x: number; y: number; tx: number; ty: number } | null = null;

  const fit = () => {
    if (!viewport || !props.width || !props.height) return;
    const { clientWidth: vw, clientHeight: vh } = viewport;
    const margin = 32;
    const sx = (vw - margin * 2) / props.width;
    const sy = (vh - margin * 2) / props.height;
    const s = Math.min(sx, sy, 1);
    setScale(s);
    setTx((vw - props.width * s) / 2);
    setTy((vh - props.height * s) / 2);
  };

  // Re-fit when src or natural dimensions change.
  createEffect(() => {
    void props.src;
    void props.width;
    void props.height;
    queueMicrotask(fit);
  });

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.ctrlKey ? 1.05 : 1.18;
    const dir = e.deltaY < 0 ? factor : 1 / factor;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale() * dir));
    // Keep the point under the cursor stationary.
    const k = next / scale();
    setTx(mx - (mx - tx()) * k);
    setTy(my - (my - ty()) * k);
    setScale(next);
  };

  const onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    if (!spaceHeld()) return;
    setPanning(true);
    dragStart = { x: e.clientX, y: e.clientY, tx: tx(), ty: ty() };
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!panning() || !dragStart) return;
    setTx(dragStart.tx + (e.clientX - dragStart.x));
    setTy(dragStart.ty + (e.clientY - dragStart.y));
  };

  const onMouseUp = () => {
    setPanning(false);
    dragStart = null;
  };

  const onDblClick = () => fit();

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === " " && !e.repeat) setSpaceHeld(true);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " ") setSpaceHeld(false);
  };

  onMount(() => {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  });
  onCleanup(() => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
  });

  const cursor = () => (panning() ? "grabbing" : spaceHeld() ? "grab" : "default");

  // Quando uma paleta é passada, geramos um data-URL com o bitmap
  // quantizado por nearest-color (RGB). Recalcula sempre que a fonte
  // ou a paleta muda. Pra paletas curtas (até ~32 cores) e imagens
  // de até alguns megapixels, isso roda em poucos ms no main thread —
  // se virar gargalo, dá pra mover pra um worker.
  const [quantSrc, setQuantSrc] = createSignal<string | null>(null);
  createEffect(() => {
    const pal = props.palette;
    const url = props.src;
    if (!pal || pal.length === 0 || !url) {
      setQuantSrc(null);
      return;
    }
    const solids = pal.filter((p) => p.kind !== "transparent");
    if (solids.length === 0) {
      setQuantSrc(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const ctx = off.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const id = ctx.getImageData(0, 0, w, h);
      const data = id.data;
      const pr = new Int32Array(solids.length);
      const pg = new Int32Array(solids.length);
      const pb = new Int32Array(solids.length);
      for (let i = 0; i < solids.length; i++) {
        const [r, g, b] = solids[i].rgb;
        pr[i] = r;
        pg[i] = g;
        pb[i] = b;
      }
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        let best = 0;
        let bestD = Infinity;
        for (let j = 0; j < solids.length; j++) {
          const dr = r - pr[j];
          const dg = g - pg[j];
          const db = b - pb[j];
          const d = dr * dr + dg * dg + db * db;
          if (d < bestD) {
            bestD = d;
            best = j;
          }
        }
        data[i] = pr[best];
        data[i + 1] = pg[best];
        data[i + 2] = pb[best];
      }
      ctx.putImageData(id, 0, 0);
      if (!cancelled) setQuantSrc(off.toDataURL("image/png"));
    };
    img.src = url;
    onCleanup(() => {
      cancelled = true;
    });
  });

  const displaySrc = () => quantSrc() ?? props.src;
  const pixelated = () => quantSrc() !== null || scale() >= 4;

  return (
    <div
      ref={viewport}
      class={`relative h-full w-full overflow-hidden ${props.class ?? ""}`}
      style={{
        "background-color": "var(--vm-surface-2)",
        "background-image":
          "linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border)), linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border))",
        "background-size": "24px 24px",
        "background-position": "0 0, 12px 12px",
        cursor: cursor(),
      }}
      onWheel={onWheel}
      onMouseDown={onMouseDown}
      onDblClick={onDblClick}
    >
      <img
        src={displaySrc()}
        alt=""
        draggable={false}
        style={{
          position: "absolute",
          left: "0",
          top: "0",
          "transform-origin": "0 0",
          transform: `translate(${tx()}px, ${ty()}px) scale(${scale()})`,
          "image-rendering": pixelated() ? "pixelated" : "auto",
          "user-select": "none",
          "pointer-events": "none",
        }}
      />
      <button
        type="button"
        onClick={fit}
        title="Reenquadrar imagem (duplo-clique também funciona)"
        class="absolute right-3 top-3 grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors"
        style={{
          "background-color": "color-mix(in srgb, var(--vm-surface) 92%, transparent)",
          color: "var(--vm-text-muted)",
          border: "1px solid var(--vm-border)",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.color = "var(--vm-text)")}
        onMouseLeave={(e) => (e.currentTarget.style.color = "var(--vm-text-muted)")}
      >
        <Maximize2 size={12} />
      </button>
      <div
        class="absolute right-3 bottom-3 rounded px-2 py-1 text-xs"
        style={{
          "background-color": "color-mix(in srgb, var(--vm-surface) 92%, transparent)",
          color: "var(--vm-text-muted)",
          "border": "1px solid var(--vm-border)",
        }}
      >
        {Math.round(scale() * 100)}% · {props.width}×{props.height}
      </div>
    </div>
  );
};
