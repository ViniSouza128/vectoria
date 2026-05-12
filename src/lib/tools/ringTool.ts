import { CircleDashed } from "lucide-solid";
import { makeShapeTool } from "./dragShape";
import { rasterizeRing } from "./rasterize";

const INNER_RATIO_SHIFT = 0.7;

export const ringTool = makeShapeTool({
  id: "ring",
  label: "Ring",
  shortcut: "o",
  Icon: CircleDashed,
  kind: "ring",
  rasterize: (dense, w, h, p, color, accum) => {
    const cx = Math.round((p.x0 + p.x1) / 2);
    const cy = Math.round((p.y0 + p.y1) / 2);
    const rx = Math.abs(p.x1 - p.x0) / 2;
    const ry = Math.abs(p.y1 - p.y0) / 2;
    const outer = Math.round(Math.max(rx, ry));
    // Shift constrains to a "thin" ring with a fixed inner:outer ratio
    // (cleaner than dragging a separate handle for inner radius).
    const inner = p.shift
      ? Math.round(outer * INNER_RATIO_SHIFT)
      : Math.max(0, outer - Math.max(2, Math.round(outer * 0.3)));
    rasterizeRing(dense, w, h, cx, cy, outer, inner, color, accum);
  },
});
