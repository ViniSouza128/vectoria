import { PenTool } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

const CLOSE_DISTANCE_PX = 8;

/**
 * Pen (P). Illustrator-style:
 *  - Click          → sharp anchor
 *  - Click + drag   → smooth anchor (symmetric handles)
 *  - Alt + drag     → asymmetric handles (handle-in stays put)
 *  - Click on first anchor when path has ≥ 3 segments → close
 *  - Esc            → finish path (open)
 */
export const penTool: VectorTool = {
  id: "vec-pen",
  label: "Pen",
  shortcut: "p",
  cursor: "crosshair",
  Icon: PenTool,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();
    let activePath: paper.Path | null = null;
    let dragSegment: paper.Segment | null = null;
    let rubberBand: paper.Path.Line | null = null;

    const finalize = () => {
      if (activePath && activePath.segments.length < 2) {
        activePath.remove();
      }
      activePath = null;
      dragSegment = null;
      rubberBand?.remove();
      rubberBand = null;
      ctx.notifySelectionChanged();
    };

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const tol = CLOSE_DISTANCE_PX / scope.view.zoom;
      if (activePath && activePath.segments.length >= 3) {
        const first = activePath.firstSegment;
        if (first && first.point.getDistance(e.point) <= tol) {
          activePath.closed = true;
          finalize();
          return;
        }
      }
      if (!activePath) {
        activePath = new scope.Path({
          strokeColor: new scope.Color(0, 0, 0),
          strokeWidth: 1 / scope.view.zoom,
          fillColor: null,
          selected: true,
        });
      }
      // paper.Path.add returns Segment | Segment[] depending on overload;
      // a single-Point call always yields one Segment.
      dragSegment = activePath.add(e.point) as paper.Segment;
    };

    tool.onMouseDrag = (e: paper.ToolEvent) => {
      if (!dragSegment) return;
      const altDown = e.modifiers.alt;
      const handleOut = e.point.subtract(dragSegment.point);
      dragSegment.handleOut = handleOut;
      if (altDown) {
        // Asymmetric: leave handleIn untouched (defaults to zero).
        if (dragSegment.handleIn.isZero()) {
          dragSegment.handleIn = new scope.Point(0, 0);
        }
      } else {
        dragSegment.handleIn = handleOut.multiply(-1);
      }
    };

    tool.onMouseUp = () => {
      dragSegment = null;
    };

    tool.onMouseMove = (e: paper.ToolEvent) => {
      if (!activePath || activePath.segments.length === 0) return;
      const last = activePath.lastSegment;
      if (!last) return;
      rubberBand?.remove();
      rubberBand = new scope.Path.Line({
        from: last.point,
        to: e.point,
        strokeColor: new scope.Color(0, 0.4, 0.75, 0.6),
        strokeWidth: 1 / scope.view.zoom,
        dashArray: [3 / scope.view.zoom, 2 / scope.view.zoom],
        guide: true,
      });
    };

    tool.onKeyDown = (e: paper.KeyEvent) => {
      if (e.key === "escape") {
        finalize();
        e.preventDefault?.();
      }
    };

    // `onDeactivate` exists at runtime but isn't on @types/paper's Tool.
    (tool as paper.Tool & { onDeactivate?: () => void }).onDeactivate = () => {
      finalize();
    };

    tool.activate();
    return tool;
  },
};
