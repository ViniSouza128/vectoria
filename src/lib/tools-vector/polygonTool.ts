import { Pentagon } from "lucide-solid";
import { makeDragShapeTool } from "./dragShape";
import { vectorToolStore } from "~/stores/vectorToolStore";

/** Polygon (Shift+P) — click + drag-out. `Sides` comes from the
 *  top-bar contextual option (3..12). Shift snaps rotation. */
export const polygonTool = makeDragShapeTool({
  id: "vec-polygon",
  label: "Polygon",
  shortcut: "shift+p",
  Icon: Pentagon,
  build(scope, a, b, shift) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const radius = Math.hypot(dx, dy);
    if (radius <= 0) return null;
    let rotation = Math.atan2(dy, dx) + Math.PI / 2;
    if (shift) {
      const step = Math.PI / 12;
      rotation = Math.round(rotation / step) * step;
    }
    const sides = Math.max(3, Math.min(12, vectorToolStore.polygonSides));
    const poly = new scope.Path.RegularPolygon({
      center: a,
      sides,
      radius,
    });
    poly.rotate((rotation * 180) / Math.PI, a);
    return poly;
  },
});
