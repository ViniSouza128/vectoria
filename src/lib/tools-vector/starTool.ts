import { Star } from "lucide-solid";
import { makeDragShapeTool } from "./dragShape";
import { vectorToolStore } from "~/stores/vectorToolStore";

/** Star (Shift+S) — click sets the centre; drag-out sets the outer
 *  radius (and rotation along the drag vector). Shift locks rotation
 *  to a 15° step so the star reads as upright. `Points` and
 *  `starInnerRatio` come from the top-bar contextual options. */
export const starTool = makeDragShapeTool({
  id: "vec-star",
  label: "Star",
  shortcut: "shift+s",
  Icon: Star,
  build(scope, a, b, shift) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const radius = Math.hypot(dx, dy);
    if (radius <= 0) return null;
    const angle = Math.atan2(dy, dx) + Math.PI / 2;
    let rotation = angle;
    if (shift) {
      const step = Math.PI / 12;
      rotation = Math.round(angle / step) * step;
    }
    const points = Math.max(3, Math.min(20, vectorToolStore.starPoints));
    const inner = Math.max(0, radius * vectorToolStore.starInnerRatio);
    // paper.Path.Star centres at `center`, with `radius1`=outer,
    // `radius2`=inner, vertical-pointing by default. Apply our
    // rotation via Item.rotate after construction.
    const star = new scope.Path.Star({
      center: a,
      points,
      radius1: radius,
      radius2: inner,
    });
    star.rotate((rotation * 180) / Math.PI, a);
    return star;
  },
});
