import { createSignal, onCleanup, onMount, type Accessor, type Setter } from "solid-js";

/**
 * Shared zoom + pan + fit hook used by every page that shows the
 * source bitmap with overlays (ImageSegmentation, PathSmoothing,
 * RemoveBackground). Returns:
 *   - a CSS transform string to apply to the *inner* content layer
 *   - event handlers (wheel, pointerdown, dblclick) the *outer*
 *     container should mount
 *   - a `screenToImage(clientX, clientY, container, imgW, imgH)`
 *     helper that accounts for the current transform when a caller
 *     needs to look up a pixel under the cursor
 *
 * Behaviour mirrors `BitmapCanvas.tsx`:
 *   - wheel zooms anchored at the cursor (Ctrl = fine step)
 *   - hold Space + drag to pan; or middle-mouse drag
 *   - double-click resets to fit-to-container (with `MARGIN` slack)
 */

const MIN_SCALE = 0.05;
const MAX_SCALE = 32;
const MARGIN = 24;

export interface ZoomPanState {
  scale: Accessor<number>;
  tx: Accessor<number>;
  ty: Accessor<number>;
  /** True while Space is held — the outer cursor swaps to "grab". */
  spaceHeld: Accessor<boolean>;
  /** True while an active pan drag is in flight. */
  panning: Accessor<boolean>;
}

export interface ZoomPanApi {
  state: ZoomPanState;
  /** Apply this to the *inner* (content) div's style.transform. */
  transform: Accessor<string>;
  /** Mount these on the outer container. */
  onWheel: (e: WheelEvent) => void;
  onPointerDown: (e: PointerEvent) => void;
  onDblClick: () => void;
  fit: () => void;
  /** Map a screen-space coord back to image-space pixel indices.
   *  Returns null if the cursor is outside the visible bitmap. */
  screenToImage: (
    clientX: number,
    clientY: number,
    container: HTMLElement,
    imgW: number,
    imgH: number,
  ) => { ix: number; iy: number } | null;
}

export function createZoomPan(args: { containerRef: () => HTMLElement | null; imgWidth: () => number; imgHeight: () => number; }): ZoomPanApi {
  const [scale, setScale] = createSignal(1);
  const [tx, setTx] = createSignal(0);
  const [ty, setTy] = createSignal(0);
  const [panning, setPanning] = createSignal(false);
  const [spaceHeld, setSpaceHeld] = createSignal(false);
  let dragStart: { x: number; y: number; tx: number; ty: number } | null = null;

  const fit = () => {
    const c = args.containerRef();
    if (!c) return;
    const w = args.imgWidth();
    const h = args.imgHeight();
    if (!w || !h) return;
    const sx = (c.clientWidth - MARGIN * 2) / w;
    const sy = (c.clientHeight - MARGIN * 2) / h;
    const s = Math.min(sx, sy, 1);
    setScale(s);
    setTx((c.clientWidth - w * s) / 2);
    setTy((c.clientHeight - h * s) / 2);
  };

  const onWheel = (e: WheelEvent) => {
    const c = args.containerRef();
    if (!c) return;
    e.preventDefault();
    const rect = c.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.ctrlKey ? 1.05 : 1.18;
    const dir = e.deltaY < 0 ? factor : 1 / factor;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale() * dir));
    const k = next / scale();
    setTx(mx - (mx - tx()) * k);
    setTy(my - (my - ty()) * k);
    setScale(next);
  };

  const onPointerDown = (e: PointerEvent) => {
    // Middle button OR left button while Space is held → pan.
    const middle = e.button === 1;
    if (!middle && !(e.button === 0 && spaceHeld())) return;
    e.preventDefault();
    setPanning(true);
    dragStart = { x: e.clientX, y: e.clientY, tx: tx(), ty: ty() };
    const target = e.currentTarget as HTMLElement;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const move = (ev: PointerEvent) => {
      if (!dragStart) return;
      setTx(dragStart.tx + (ev.clientX - dragStart.x));
      setTy(dragStart.ty + (ev.clientY - dragStart.y));
    };
    const up = (ev: PointerEvent) => {
      setPanning(false);
      dragStart = null;
      try {
        target.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onDblClick = () => fit();

  const onKeyDown = (e: KeyboardEvent) => {
    // Only react when no input has focus — typing into a text field
    // shouldn't trigger pan mode.
    const tag = (document.activeElement as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.key === " " && !e.repeat) {
      e.preventDefault();
      setSpaceHeld(true);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " ") setSpaceHeld(false);
  };

  onMount(() => {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    // Defer initial fit one frame so the container has measured.
    queueMicrotask(fit);
  });
  onCleanup(() => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
  });

  const transform = () => `translate(${tx()}px, ${ty()}px) scale(${scale()})`;

  const screenToImage = (
    clientX: number,
    clientY: number,
    container: HTMLElement,
    imgW: number,
    imgH: number,
  ) => {
    const rect = container.getBoundingClientRect();
    // Reverse the transform: image-space = (screen - container_origin - translate) / scale.
    const ix = Math.floor((clientX - rect.left - tx()) / scale());
    const iy = Math.floor((clientY - rect.top - ty()) / scale());
    if (ix < 0 || iy < 0 || ix >= imgW || iy >= imgH) return null;
    return { ix, iy };
  };

  return {
    state: { scale, tx, ty, spaceHeld, panning },
    transform,
    onWheel,
    onPointerDown,
    onDblClick,
    fit,
    screenToImage,
  };
}

/** Cursor accessor matching the BitmapCanvas semantics. Used by
 *  consumers that want the same hover affordance. */
export function zoomPanCursor(state: ZoomPanState, base: string = "default"): string {
  if (state.panning()) return "grabbing";
  if (state.spaceHeld()) return "grab";
  return base;
}

// Keep the unused setter types referenced so the public surface stays
// stable for callers that want to drive scale/tx/ty externally later.
export type _ZoomPanSetters = { setScale: Setter<number>; setTx: Setter<number>; setTy: Setter<number> };
