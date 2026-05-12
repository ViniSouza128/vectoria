import { Plus } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

const HIT_TOL_PX = 6;

/**
 * Add Anchor (`+`). Hover over an existing path segment to see a
 * phantom anchor; click to insert it at the curve parameter
 * `divideAt` returns — preserves the curve shape exactly because
 * paper.js subdivides via De Casteljau.
 */
export const addAnchorTool: VectorTool = {
  id: "vec-add-anchor",
  label: "Add Anchor",
  shortcut: "+",
  cursor: "crosshair",
  Icon: Plus,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();
    let phantom: paper.Path.Circle | null = null;

    const clearPhantom = () => {
      phantom?.remove();
      phantom = null;
    };

    const findCurveHit = (point: paper.Point) => {
      const tol = HIT_TOL_PX / scope.view.zoom;
      return scope.project.hitTest(point, { curves: true, tolerance: tol });
    };

    tool.onMouseMove = (e: paper.ToolEvent) => {
      clearPhantom();
      const hit = findCurveHit(e.point);
      if (!hit || !hit.location) return;
      phantom = new scope.Path.Circle({
        center: hit.location.point,
        radius: 4 / scope.view.zoom,
        strokeColor: new scope.Color(0, 0.4, 0.75),
        strokeWidth: 1.5 / scope.view.zoom,
        fillColor: new scope.Color(1, 1, 1),
        guide: true,
      });
    };

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const hit = findCurveHit(e.point);
      if (!hit || !hit.location || !(hit.item instanceof scope.Path)) return;
      const path = hit.item as paper.Path;
      path.divideAt(hit.location);
      clearPhantom();
      ctx.notifySelectionChanged();
    };

    // `onDeactivate` exists at runtime but isn't on @types/paper's Tool.
    (tool as paper.Tool & { onDeactivate?: () => void }).onDeactivate = () => clearPhantom();

    tool.activate();
    return tool;
  },
};
