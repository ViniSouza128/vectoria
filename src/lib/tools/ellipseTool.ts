import { Circle } from "lucide-solid";
import { makeShapeTool } from "./dragShape";
import { rasterizeEllipse } from "./rasterize";
import { toolStore } from "~/stores/toolStore";

export const ellipseTool = makeShapeTool({
  id: "ellipse",
  label: "Ellipse",
  shortcut: "e",
  Icon: Circle,
  kind: "ellipse",
  rasterize: (dense, w, h, p, color, accum) => {
    const cx = Math.round((p.x0 + p.x1) / 2);
    const cy = Math.round((p.y0 + p.y1) / 2);
    let rx = Math.round(Math.abs(p.x1 - p.x0) / 2);
    let ry = Math.round(Math.abs(p.y1 - p.y0) / 2);
    if (p.shift) {
      const r = Math.min(rx, ry);
      rx = r;
      ry = r;
    }
    rasterizeEllipse(dense, w, h, cx, cy, rx, ry, color, toolStore.ellipseFilled, accum);
  },
});
