import { Pentagon } from "lucide-solid";
import { makeShapeTool } from "./dragShape";
import { rasterizePolygon } from "./rasterize";
import { toolStore } from "~/stores/toolStore";

export const polygonTool = makeShapeTool({
  id: "polygon",
  label: "Polygon",
  shortcut: "y",
  Icon: Pentagon,
  kind: "polygon",
  rasterize: (dense, w, h, p, color, accum) => {
    const cx = p.x0;
    const cy = p.y0;
    const radius = Math.round(Math.hypot(p.x1 - p.x0, p.y1 - p.y0));
    if (radius <= 0) return;
    const rotation = Math.atan2(p.y1 - p.y0, p.x1 - p.x0) + Math.PI / 2;
    rasterizePolygon(dense, w, h, cx, cy, radius, toolStore.polygonSides, rotation, color, accum);
  },
});
