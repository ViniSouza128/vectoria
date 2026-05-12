import { Square } from "lucide-solid";
import { makeDragShapeTool } from "./dragShape";
import { vectorToolStore } from "~/stores/vectorToolStore";

/** Rectangle (M) — click + drag. Shift → square. Live corner radius
 *  read from `vectorToolStore.rectCornerRadius` (slider in the
 *  contextual top-bar options). */
export const rectangleTool = makeDragShapeTool({
  id: "vec-rect",
  label: "Rectangle",
  shortcut: "m",
  Icon: Square,
  build(scope, a, b, shift) {
    let bb = b;
    if (shift) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const m = Math.min(Math.abs(dx), Math.abs(dy));
      bb = new scope.Point(a.x + Math.sign(dx) * m, a.y + Math.sign(dy) * m);
    }
    if (Math.abs(bb.x - a.x) === 0 && Math.abs(bb.y - a.y) === 0) return null;
    const rect = new scope.Rectangle(a, bb);
    const r = vectorToolStore.rectCornerRadius;
    const path =
      r > 0
        ? new scope.Path.Rectangle({ rectangle: rect, radius: r })
        : new scope.Path.Rectangle({ rectangle: rect });
    // Tag so the Properties panel can keep showing the Live Corners
    // control after the segments have been rebuilt (E15).
    path.data = { ...(path.data || {}), kind: "rect", cornerRadius: r };
    return path;
  },
});
