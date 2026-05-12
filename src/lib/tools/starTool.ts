import { Star } from "lucide-solid";
import { makeShapeTool } from "./dragShape";
import { rasterizeStar } from "./rasterize";
import { toolStore } from "~/stores/toolStore";

export const starTool = makeShapeTool({
  id: "star",
  label: "Star",
  shortcut: "t",
  Icon: Star,
  kind: "star",
  rasterize: (dense, w, h, p, color, accum) => {
    const cx = p.x0;
    const cy = p.y0;
    const outer = Math.round(Math.hypot(p.x1 - p.x0, p.y1 - p.y0));
    if (outer <= 0) return;
    const rotation = Math.atan2(p.y1 - p.y0, p.x1 - p.x0) + Math.PI / 2;
    const inner = Math.round(outer * toolStore.starInnerRatio);
    rasterizeStar(dense, w, h, cx, cy, outer, inner, toolStore.starPoints, rotation, color, accum);
  },
});
