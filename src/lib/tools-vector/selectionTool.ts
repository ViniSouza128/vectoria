import { MousePointer2 } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";
import { snapPoint } from "~/lib/vectorSnap";
import { setLastDelta } from "~/lib/vectorClipboard";

/**
 * Selection (V) — Illustrator's black arrow.
 *  - Click on item        → select (paper auto-shows bounding box)
 *  - Shift+click          → toggle membership
 *  - Click on empty space → start marquee
 *  - Marquee drag         → select every item the rect intersects
 *  - Drag                 → moves the selection with snap (guides /
 *                            grid / anchors / edges, see vectorSnap)
 *  - Arrow keys           → nudge selection by 1 px (Shift = 10 px)
 */
export const selectionTool: VectorTool = {
  id: "vec-selection",
  label: "Selection",
  shortcut: "v",
  cursor: "default",
  Icon: MousePointer2,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();
    let marquee: paper.Path.Rectangle | null = null;
    let marqueeStart: paper.Point | null = null;
    let dragging = false;
    // Track the cumulative move since drag start so we can publish the
    // total translation to the clipboard on mouseUp (used by Duplicate).
    let dragStartPoint: paper.Point | null = null;
    // Position of the dragged "key" item at drag start. Snap targets a
    // candidate position derived from this anchor + cumulative delta —
    // not the raw cursor — so snapping is stable even after big jumps.
    let keyItemStart: paper.Point | null = null;
    let keyItem: paper.Item | null = null;
    let totalDelta = { x: 0, y: 0 };

    const clearSelection = () => {
      for (const item of scope.project.selectedItems) item.selected = false;
    };

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const me = e;
      dragging = false;
      dragStartPoint = null;
      keyItemStart = null;
      keyItem = null;
      totalDelta = { x: 0, y: 0 };
      const hit = scope.project.hitTest(e.point, {
        fill: true,
        stroke: true,
        segments: false,
        tolerance: 4 / scope.view.zoom,
      });
      if (hit && hit.item) {
        const top = topLevelOf(hit.item, scope);
        if (me.modifiers.shift) {
          top.selected = !top.selected;
        } else if (!top.selected) {
          clearSelection();
          top.selected = true;
        }
        ctx.notifySelectionChanged();
        dragging = true;
        dragStartPoint = e.point.clone();
        keyItem = top;
        keyItemStart = top.position.clone();
        return;
      }
      // Empty space: clear (unless shift), start marquee.
      if (!me.modifiers.shift) clearSelection();
      marqueeStart = e.point;
      ctx.notifySelectionChanged();
    };

    tool.onMouseDrag = (e: paper.ToolEvent) => {
      if (dragging && dragStartPoint && keyItem && keyItemStart) {
        // Compute the would-be position for the "key" (clicked) item,
        // snap that, then apply the resulting delta to every selected
        // item. This keeps the whole selection coherent.
        const cursorDelta = e.point.subtract(dragStartPoint);
        const wouldBe = keyItemStart.add(cursorDelta);
        const moving = scope.project.selectedItems;
        const snapped = snapPoint(scope, wouldBe, moving);
        const newDelta = snapped.point.subtract(keyItem.position);
        for (const item of moving) {
          item.position = item.position.add(newDelta);
        }
        totalDelta = {
          x: keyItem.position.x - keyItemStart.x,
          y: keyItem.position.y - keyItemStart.y,
        };
        return;
      }
      if (!marqueeStart) return;
      marquee?.remove();
      marquee = new scope.Path.Rectangle({
        from: marqueeStart,
        to: e.point,
        strokeColor: new scope.Color(0, 0.4, 0.75),
        strokeWidth: 1 / scope.view.zoom,
        dashArray: [4 / scope.view.zoom, 2 / scope.view.zoom],
        fillColor: new scope.Color(0, 0.4, 0.75, 0.08),
        guide: true,
        selected: false,
      });
    };

    tool.onMouseUp = () => {
      if (marquee && marqueeStart) {
        const rect = marquee.bounds;
        for (const item of scope.project.activeLayer.children) {
          if (item === marquee) continue;
          if (item.bounds.intersects(rect)) item.selected = true;
        }
        marquee.remove();
        marquee = null;
        marqueeStart = null;
        ctx.notifySelectionChanged();
        return;
      }
      if (dragging) {
        if (totalDelta.x !== 0 || totalDelta.y !== 0) {
          setLastDelta(totalDelta.x, totalDelta.y);
        }
        ctx.notifySelectionChanged();
      }
      dragging = false;
      dragStartPoint = null;
      keyItemStart = null;
      keyItem = null;
      totalDelta = { x: 0, y: 0 };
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
      for (const item of scope.project.selectedItems) {
        item.position = item.position.add(new scope.Point(dx, dy));
        moved = true;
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

function topLevelOf(item: paper.Item, scope: paper.PaperScope): paper.Item {
  let cur: paper.Item | null = item;
  const root = scope.project.activeLayer;
  while (cur && cur.parent && cur.parent !== root) cur = cur.parent;
  return cur ?? item;
}
