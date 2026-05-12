import { Pipette } from "lucide-solid";
import { sample } from "~/lib/editing";
import { setProject } from "~/stores/projectStore";
import type { Tool, ToolContext, PointerInfo } from "./types";

const eyedropperTool: Tool = {
  id: "eyedropper",
  label: "Color Eyedropper",
  shortcut: "c",
  cursor: "crosshair",
  Icon: Pipette,

  onPointerDown(p: PointerInfo, _ctx: ToolContext) {
    const idx = sample(p.x, p.y);
    if (idx === null) return;
    setProject("paletteUi", "selectedIndex", idx);
  },
};

export { eyedropperTool };
