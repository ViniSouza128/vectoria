import { Minus } from "lucide-solid";
import { makeDragShapeTool } from "./dragShape";

const SNAP_STEP_RAD = Math.PI / 12; // 15°

/** Line (`\`) — click + drag. Shift snaps the endpoint to the nearest
 *  15° angle from the start. */
export const lineTool = makeDragShapeTool({
  id: "vec-line",
  label: "Line",
  shortcut: "\\",
  Icon: Minus,
  build(scope, a, b, shift) {
    let end = b;
    if (shift) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy);
        const snapped = Math.round(Math.atan2(dy, dx) / SNAP_STEP_RAD) * SNAP_STEP_RAD;
        end = new scope.Point(a.x + len * Math.cos(snapped), a.y + len * Math.sin(snapped));
      }
    }
    return new scope.Path.Line({ from: a, to: end });
  },
});
