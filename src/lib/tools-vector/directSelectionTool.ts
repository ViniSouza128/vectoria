import { Anchor } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

/**
 * Direct Selection (A) — Illustrator's white arrow. Operates on
 * individual segments (anchors) instead of whole items.
 *  - Click on path        → show all anchors of that path
 *  - Click on anchor      → select just that anchor
 *  - Shift+click          → toggle anchor membership
 *  - Drag selected anchor → move it
 *  - Arrow keys           → nudge selected anchors (Shift = 10 px)
 */
export const directSelectionTool: VectorTool = {
  id: "vec-direct-selection",
  label: "Direct Selection",
  shortcut: "a",
  cursor: "default",
  Icon: Anchor,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();
    let draggingSegments: paper.Segment[] = [];

    const clearAnchorSelection = () => {
      for (const item of scope.project.getItems({ class: scope.Path })) {
        const path = item as paper.Path;
        path.fullySelected = false;
        path.selected = false;
        for (const s of path.segments) s.selected = false;
      }
    };

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const me = e;
      const tol = 6 / scope.view.zoom;
      draggingSegments = [];
      const segHit = scope.project.hitTest(e.point, {
        segments: true,
        tolerance: tol,
      });
      if (segHit && segHit.segment) {
        if (!me.modifiers.shift) {
          clearAnchorSelection();
        }
        segHit.segment.selected = true;
        draggingSegments = [segHit.segment];
        ctx.notifySelectionChanged();
        return;
      }
      const pathHit = scope.project.hitTest(e.point, {
        fill: true,
        stroke: true,
        tolerance: tol,
      });
      if (pathHit && pathHit.item && pathHit.item instanceof scope.Path) {
        if (!me.modifiers.shift) clearAnchorSelection();
        (pathHit.item as paper.Path).fullySelected = true;
        ctx.notifySelectionChanged();
        return;
      }
      if (!me.modifiers.shift) {
        clearAnchorSelection();
        ctx.notifySelectionChanged();
      }
    };

    tool.onMouseDrag = (e: paper.ToolEvent) => {
      if (draggingSegments.length === 0) return;
      for (const s of draggingSegments) {
        s.point = s.point.add(e.delta);
      }
    };

    tool.onMouseUp = () => {
      if (draggingSegments.length > 0) ctx.notifySelectionChanged();
      draggingSegments = [];
    };

    tool.onKeyDown = (e: paper.KeyEvent) => {
      const step = e.modifiers.shift ? 10 : 1;
      let dx = 0;
      let dy = 0;
      switch (e.key) {
        case "left":
          dx = -step;
          break;
        case "right":
          dx = step;
          break;
        case "up":
          dy = -step;
          break;
        case "down":
          dy = step;
          break;
        default:
          return;
      }
      let moved = false;
      for (const item of scope.project.getItems({ class: scope.Path })) {
        const path = item as paper.Path;
        for (const seg of path.segments) {
          if (seg.selected) {
            seg.point = seg.point.add(new scope.Point(dx, dy));
            moved = true;
          }
        }
      }
      if (moved) {
        ctx.notifySelectionChanged();
        e.preventDefault?.();
      }
    };

    tool.activate();
    return tool;
  },
};
