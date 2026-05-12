import { Spline } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

const HIT_TOL_PX = 6;

interface WidthPoint {
  /** Pixel offset along the path (paper.CurveLocation.offset). */
  offset: number;
  width: number;
}

/**
 * Width (Shift+W). Click on a path at any point + drag perpendicular
 * to set a local width. paper.js doesn't ship a variable-width stroke
 * primitive in 0.12, so we store the width-points on the path's
 * `data.widthPoints` and render them as concentric circles on a
 * guide overlay. A future polish pass can rasterise them into an
 * outline `Path` for true variable-width geometry (see DECISIONS 046).
 */
export const widthTool: VectorTool = {
  id: "vec-width",
  label: "Width",
  shortcut: "shift+w",
  cursor: "crosshair",
  Icon: Spline,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();
    const overlay = new scope.Group({ name: "width-overlay" });
    let dragging: { path: paper.Path; wp: WidthPoint } | null = null;

    const renderOverlay = () => {
      overlay.removeChildren();
      const items = scope.project.activeLayer
        ? scope.project.activeLayer.getItems({ class: scope.Path })
        : [];
      for (const it of items) {
        const path = it as paper.Path;
        const widths: WidthPoint[] | undefined = (path.data && path.data.widthPoints) || undefined;
        if (!widths || widths.length === 0) continue;
        for (const w of widths) {
          const center = path.getPointAt(w.offset);
          if (!center) continue;
          overlay.addChild(
            new scope.Path.Circle({
              center,
              radius: Math.max(1, w.width / 2),
              strokeColor: new scope.Color(0.15, 0.6, 0.95),
              strokeWidth: 1 / scope.view.zoom,
              fillColor: new scope.Color(0.15, 0.6, 0.95, 0.2),
              guide: true,
            }),
          );
        }
      }
    };

    renderOverlay();

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const hit = scope.project.hitTest(e.point, {
        curves: true,
        tolerance: HIT_TOL_PX / scope.view.zoom,
      });
      if (!hit || !hit.location || !(hit.item instanceof scope.Path)) return;
      const path = hit.item as paper.Path;
      const offset = hit.location.offset;
      if (!Number.isFinite(offset)) return;
      const widths: WidthPoint[] = (path.data && path.data.widthPoints) || [];
      const wp: WidthPoint = { offset, width: 2 };
      widths.push(wp);
      path.data = { ...(path.data || {}), widthPoints: widths };
      dragging = { path, wp };
      renderOverlay();
    };

    tool.onMouseDrag = (e: paper.ToolEvent) => {
      if (!dragging) return;
      const center = dragging.path.getPointAt(dragging.wp.offset);
      if (!center) return;
      dragging.wp.width = Math.max(1, center.getDistance(e.point) * 2);
      renderOverlay();
    };

    tool.onMouseUp = () => {
      if (dragging) ctx.notifySelectionChanged();
      dragging = null;
    };

    // `onDeactivate` exists at runtime but isn't on @types/paper's Tool.
    (tool as paper.Tool & { onDeactivate?: () => void }).onDeactivate = () => {
      overlay.remove();
    };

    tool.activate();
    return tool;
  },
};
