import { ZoomIn } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

const STEP = 1.4;

/**
 * Zoom (Z) — click zooms in around the cursor. Alt-click (or
 * Alt+wheel handled at the canvas layer) zooms out. Marquee zoom (drag
 * to draw a target box) lands when Phase 4 polish gets to it.
 */
export const zoomTool: VectorTool = {
  id: "vec-zoom",
  label: "Zoom",
  shortcut: "z",
  cursor: "zoom-in",
  Icon: ZoomIn,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const factor = e.modifiers.alt ? 1 / STEP : STEP;
      const before = e.point;
      scope.view.zoom = Math.max(0.02, Math.min(64, scope.view.zoom * factor));
      const after = scope.view.viewToProject(scope.view.projectToView(before));
      scope.view.center = scope.view.center.add(before.subtract(after));
    };

    tool.activate();
    return tool;
  },
};
