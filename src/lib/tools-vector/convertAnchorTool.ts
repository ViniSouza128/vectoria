import { RotateCcw } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

const HIT_TOL_PX = 8;

/**
 * Convert Anchor (Shift+C). Toggles a segment between *corner* (zero
 * handles) and *smooth*:
 *   smooth → corner: zero both handles
 *   corner → smooth: orient handles along the prev→next chord with
 *           length 1/4 of that chord, so the new curve passes
 *           through the same point and joins smoothly with both
 *           neighbours.
 */
export const convertAnchorTool: VectorTool = {
  id: "vec-convert-anchor",
  label: "Convert Anchor",
  shortcut: "shift+c",
  cursor: "crosshair",
  Icon: RotateCcw,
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
        strokeColor: new scope.Color(0.4, 0.2, 0.8),
        strokeWidth: 1.5 / scope.view.zoom,
        fillColor: null,
        guide: true,
      });
    };

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const hit = findSegmentHit(e.point);
      if (!hit || !hit.segment) return;
      const seg = hit.segment;
      const isSmooth = !seg.handleIn.isZero() || !seg.handleOut.isZero();
      if (isSmooth) {
        seg.handleIn = new scope.Point(0, 0);
        seg.handleOut = new scope.Point(0, 0);
      } else {
        const prev = seg.previous?.point ?? seg.point;
        const next = seg.next?.point ?? seg.point;
        const chord = next.subtract(prev);
        if (chord.length > 0) {
          const dir = chord.normalize();
          const d = chord.length / 4;
          seg.handleIn = dir.multiply(-d);
          seg.handleOut = dir.multiply(d);
        }
      }
      clearHighlight();
      ctx.notifySelectionChanged();
    };

    // `onDeactivate` exists at runtime but isn't on @types/paper's Tool.
    (tool as paper.Tool & { onDeactivate?: () => void }).onDeactivate = () => clearHighlight();

    tool.activate();
    return tool;
  },
};
