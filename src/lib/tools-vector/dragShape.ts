import type { Component } from "solid-js";
import type { VectorTool, VectorToolContext } from "./types";

/**
 * Factory for click-and-drag shape tools. Each shape supplies a
 * `build(scope, a, b, shift)` callback that returns a fresh
 * `paper.Path`; this module handles the drag plumbing, preview
 * rerendering, zero-size discard and onDeactivate cleanup.
 */

interface ShapeFactoryOpts {
  id: string;
  label: string;
  shortcut: string;
  Icon: Component<{ size?: number }>;
  build(
    scope: paper.PaperScope,
    a: paper.Point,
    b: paper.Point,
    shift: boolean,
  ): paper.Path | null;
}

export function makeDragShapeTool(opts: ShapeFactoryOpts): VectorTool {
  return {
    id: opts.id,
    label: opts.label,
    shortcut: opts.shortcut,
    cursor: "crosshair",
    Icon: opts.Icon,
    activate(ctx: VectorToolContext) {
      const { scope } = ctx;
      const tool = new scope.Tool();
      let preview: paper.Path | null = null;
      let downPoint: paper.Point | null = null;

      const reset = () => {
        preview?.remove();
        preview = null;
        downPoint = null;
      };

      const decorate = (p: paper.Path) => {
        p.strokeColor = new scope.Color(0, 0, 0);
        p.strokeWidth = 1 / scope.view.zoom;
        p.fillColor = null;
        p.selected = true;
      };

      tool.onMouseDown = (e: paper.ToolEvent) => {
        preview?.remove();
        preview = null;
        downPoint = e.point;
      };

      tool.onMouseDrag = (e: paper.ToolEvent) => {
        if (!downPoint) return;
        preview?.remove();
        const built = opts.build(scope, downPoint, e.point, e.modifiers.shift);
        if (!built) {
          preview = null;
          return;
        }
        decorate(built);
        preview = built;
      };

      tool.onMouseUp = () => {
        if (preview) {
          const b = preview.bounds;
          if ((b.width === 0 && b.height === 0) || preview.segments.length < 2) {
            preview.remove();
          }
        }
        preview = null;
        downPoint = null;
        ctx.notifySelectionChanged();
      };

      (tool as paper.Tool & { onDeactivate?: () => void }).onDeactivate = reset;

      tool.activate();
      return tool;
    },
  };
}
