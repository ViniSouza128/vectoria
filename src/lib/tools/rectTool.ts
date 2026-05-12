import { Square } from "lucide-solid";
import { makeShapeTool } from "./dragShape";
import { makeSquare, rasterizeRect } from "./rasterize";
import { toolStore } from "~/stores/toolStore";

export const rectTool = makeShapeTool({
  id: "rect",
  label: "Rectangle",
  shortcut: "r",
  Icon: Square,
  kind: "rect",
  resolve: (p) => {
    if (!p.shift) return p;
    const s = makeSquare(p.x0, p.y0, p.x1, p.y1);
    return { ...p, x1: s.x, y1: s.y };
  },
  rasterize: (dense, w, h, p, color, accum) => {
    const end = p.shift ? makeSquare(p.x0, p.y0, p.x1, p.y1) : { x: p.x1, y: p.y1 };
    rasterizeRect(dense, w, h, p.x0, p.y0, end.x, end.y, color, toolStore.rectFilled, accum);
  },
});
