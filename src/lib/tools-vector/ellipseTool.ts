import { Circle } from "lucide-solid";
import { makeDragShapeTool } from "./dragShape";

/** Ellipse (L) — click + drag inscribes an ellipse in the bounding
 *  rect. Shift → circle (the rect equalises to min of width/height). */
export const ellipseTool = makeDragShapeTool({
  id: "vec-ellipse",
  label: "Ellipse",
  shortcut: "l",
  Icon: Circle,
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
    return new scope.Path.Ellipse({ rectangle: rect });
  },
});
