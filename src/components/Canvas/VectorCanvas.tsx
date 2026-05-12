import {
  Show,
  createEffect,
  onCleanup,
  onMount,
  type Component,
} from "solid-js";
import paper from "paper";
import { bumpViewTick } from "~/stores/vectorViewStore";

/**
 * paper.js-backed canvas used by the Vector Editor (Phase 4).
 *
 * - Owns a dedicated `PaperScope` per mount, so the global scope stays
 *   free for tests / future canvases.
 * - Two layers of pointer handling: a high-priority capture listener
 *   that handles wheel-zoom and Space-pan regardless of the active
 *   tool, and paper's own Tool dispatch for the rest.
 * - Exposes an imperative `VectorCanvasApi` once paper finishes setup
 *   so the page can wire SVG import, fit, undo state queries.
 */

export interface VectorCanvasApi {
  scope: paper.PaperScope;
  exportSVG(): string;
  fit(): void;
  zoomBy(factor: number, atView?: { x: number; y: number }): void;
  getSelection(): paper.Item[];
  /** Force a fresh `paper.project.importSVG` from the supplied string.
   *  Clears the previous project content. */
  importSVG(svg: string): void;
}

interface Props {
  /** Initial SVG to import. Subsequent changes are reflected by
   *  calling `api.importSVG` from the page; this prop is only read on
   *  mount so paper doesn't fight Solid for re-entry. */
  initialSvg?: string | null;
  /** Project artboard dimensions — used to fit on mount even before
   *  any SVG is imported. */
  width: number;
  height: number;
  onReady?: (api: VectorCanvasApi) => void;
}

export const VectorCanvas: Component<Props> = (props) => {
  let canvasEl: HTMLCanvasElement | undefined;
  let scope: paper.PaperScope | undefined;
  let resizeObserver: ResizeObserver | undefined;
  let spaceHeld = false;
  let panOrigin: { vx: number; vy: number; center: paper.Point } | null = null;

  const syncSize = () => {
    if (!canvasEl || !scope) return;
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    scope.view.viewSize = new scope.Size(rect.width, rect.height);
    bumpViewTick();
  };

  const fit = () => {
    if (!scope) return;
    const project = scope.project;
    if (!project) return;
    const bounds = project.activeLayer?.bounds;
    if (!bounds || bounds.width === 0 || bounds.height === 0) return;
    const view = scope.view;
    const margin = 0.92;
    const zx = view.viewSize.width / bounds.width;
    const zy = view.viewSize.height / bounds.height;
    view.zoom = Math.min(zx, zy) * margin;
    view.center = bounds.center;
    bumpViewTick();
  };

  const zoomBy = (factor: number, atView?: { x: number; y: number }) => {
    if (!scope) return;
    const view = scope.view;
    const anchor = atView
      ? new scope.Point(atView.x, atView.y)
      : new scope.Point(view.viewSize.width / 2, view.viewSize.height / 2);
    const before = view.viewToProject(anchor);
    view.zoom = Math.max(0.02, Math.min(64, view.zoom * factor));
    const after = view.viewToProject(anchor);
    view.center = view.center.add(before.subtract(after));
    bumpViewTick();
  };

  const importSvg = (svg: string) => {
    if (!scope) return;
    const project = scope.project;
    project.clear();
    try {
      project.importSVG(svg, { expandShapes: false, insert: true });
    } catch (e) {
      console.warn("VectorCanvas importSVG failed", e);
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (!scope || !canvasEl) return;
    e.preventDefault();
    const rect = canvasEl.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;
    const step = e.ctrlKey ? 1.05 : 1.15;
    const factor = e.deltaY < 0 ? step : 1 / step;
    zoomBy(factor, { x: vx, y: vy });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === " " && !e.repeat) {
      spaceHeld = true;
      if (canvasEl) canvasEl.style.cursor = "grab";
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " ") {
      spaceHeld = false;
      if (canvasEl) canvasEl.style.cursor = "";
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!spaceHeld || !scope || !canvasEl) return;
    e.stopPropagation();
    e.preventDefault();
    canvasEl.setPointerCapture(e.pointerId);
    panOrigin = {
      vx: e.clientX,
      vy: e.clientY,
      center: scope.view.center.clone(),
    };
    canvasEl.style.cursor = "grabbing";
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!panOrigin || !scope) return;
    e.stopPropagation();
    const dx = (e.clientX - panOrigin.vx) / scope.view.zoom;
    const dy = (e.clientY - panOrigin.vy) / scope.view.zoom;
    scope.view.center = panOrigin.center.subtract(new scope.Point(dx, dy));
    bumpViewTick();
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!panOrigin) return;
    e.stopPropagation();
    panOrigin = null;
    if (canvasEl) canvasEl.style.cursor = spaceHeld ? "grab" : "";
    canvasEl?.releasePointerCapture(e.pointerId);
  };

  const onDblClick = (e: MouseEvent) => {
    e.preventDefault();
    fit();
  };

  onMount(() => {
    if (!canvasEl) return;
    const s = new paper.PaperScope();
    s.setup(canvasEl);
    scope = s;
    syncSize();
    if (props.initialSvg) {
      importSvg(props.initialSvg);
      // Defer fit so the project bounds update first.
      queueMicrotask(fit);
    }
    resizeObserver = new ResizeObserver(() => syncSize());
    resizeObserver.observe(canvasEl);

    canvasEl.addEventListener("wheel", onWheel, { passive: false });
    canvasEl.addEventListener("pointerdown", onPointerDown, { capture: true });
    canvasEl.addEventListener("pointermove", onPointerMove, { capture: true });
    canvasEl.addEventListener("pointerup", onPointerUp, { capture: true });
    canvasEl.addEventListener("dblclick", onDblClick);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    props.onReady?.({
      scope: s,
      exportSVG: () => {
        const result = s.project.exportSVG({ asString: true });
        return typeof result === "string" ? result : (result as SVGElement).outerHTML;
      },
      fit,
      zoomBy,
      getSelection: () => s.project.selectedItems ?? [],
      importSVG: importSvg,
    });
  });

  // Re-import on prop change (page can also call api.importSVG; the
  // effect is here so a swap of `initialSvg` post-mount still lands).
  createEffect(() => {
    const svg = props.initialSvg;
    if (!scope || svg == null) return;
    importSvg(svg);
    queueMicrotask(fit);
  });

  onCleanup(() => {
    resizeObserver?.disconnect();
    if (canvasEl) {
      canvasEl.removeEventListener("wheel", onWheel);
      canvasEl.removeEventListener("pointerdown", onPointerDown, { capture: true } as EventListenerOptions);
      canvasEl.removeEventListener("pointermove", onPointerMove, { capture: true } as EventListenerOptions);
      canvasEl.removeEventListener("pointerup", onPointerUp, { capture: true } as EventListenerOptions);
      canvasEl.removeEventListener("dblclick", onDblClick);
    }
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    scope?.project?.remove();
    scope = undefined;
  });

  return (
    <div
      class="relative h-full w-full"
      style={{
        "background-color": "var(--vm-surface-2)",
        "background-image":
          "linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border)), linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border))",
        "background-size": "24px 24px",
        "background-position": "0 0, 12px 12px",
      }}
    >
      <canvas
        ref={canvasEl!}
        class="absolute inset-0 h-full w-full"
        style={{ "touch-action": "none" }}
        data-paper-resize="true"
      />
      <Show when={!props.width || !props.height}>
        <div
          class="pointer-events-none absolute inset-0 grid place-items-center text-sm"
          style={{ color: "var(--vm-text-faint)" }}
        >
          Load an image first.
        </div>
      </Show>
    </div>
  );
};
