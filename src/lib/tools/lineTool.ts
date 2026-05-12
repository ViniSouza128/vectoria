import { Minus } from "lucide-solid";
import { makeShapeTool } from "./dragShape";
import { bresenhamLine, snapLine15 } from "./rasterize";
import { toolStore } from "~/stores/toolStore";

export const lineTool = makeShapeTool({
  id: "line",
  label: "Line",
  shortcut: "l",
  Icon: Minus,
  kind: "line",
  resolve: (p) => {
    if (!p.shift) return p;
    const s = snapLine15(p.x0, p.y0, p.x1, p.y1);
    return { ...p, x1: s.x, y1: s.y };
  },
  rasterize: (dense, w, h, p, color, accum) => {
    const end = p.shift ? snapLine15(p.x0, p.y0, p.x1, p.y1) : { x: p.x1, y: p.y1 };
    bresenhamLine(dense, w, h, p.x0, p.y0, end.x, end.y, toolStore.lineThickness, color, accum);
  },
});
