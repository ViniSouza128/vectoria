import { Minus } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

const HIT_TOL_PX = 8;

/**
 * Delete Anchor (`-`). Hover over a segment → red highlight; click →
 * `Segment.remove()`. paper.js re-fits the two surrounding curves to
 * a single curve passing through the same endpoints; visual change
 * is small for mid-curve anchors and proportional to the deleted
 * segment's curvature for corner anchors.
 */
export const deleteAnchorTool: VectorTool = {
  id: "vec-delete-anchor",
  label: "Delete Anchor",
  shortcut: "-",
  cursor: "crosshair",
  Icon: Minus,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();
    let highlight: paper.Path.Circle | null = null;

    const clearHighlight = () => {
      highlight?.remove();
      highlight = null;
    };

    const findSegmentHit = (point: paper.Point) => {
      const tol = HIT_TOL_PX / scope.view.zoom;
      return scope.project.hitTest(point, { segments: true, tolerance: tol });
    };

    tool.onMouseMove = (e: paper.ToolEvent) => {
      clearHighlight();
      const hit = findSegmentHit(e.point);
      if (!hit || !hit.segment) return;
      highlight = new scope.Path.Circle({
        center: hit.segment.point,
        radius: 5 / scope.view.zoom,
        strokeColor: new scope.Color(0.86, 0.15, 0.15),
        strokeWidth: 1.5 / scope.view.zoom,
        fillColor: new scope.Color(1, 0.9, 0.9, 0.4),
        guide: true,
      });
    };

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const hit = findSegmentHit(e.point);
      if (!hit || !hit.segment) return;
      hit.segment.remove();
      clearHighlight();
      ctx.notifySelectionChanged();
    };

    // `onDeactivate` exists at runtime but isn't on @types/paper's Tool.
    (tool as paper.Tool & { onDeactivate?: () => void }).onDeactivate = () => clearHighlight();

    tool.activate();
    return tool;
  },
};
