import { Hand } from "lucide-solid";
import { registerTool } from "~/stores/toolStore";
import type { Tool } from "./types";
import { pencilTool } from "./pencilTool";
import { fillTool } from "./fillTool";
import { eyedropperTool } from "./eyedropperTool";
import { lineTool } from "./lineTool";
import { rectTool } from "./rectTool";
import { ellipseTool } from "./ellipseTool";
import { ringTool } from "./ringTool";
import { starTool } from "./starTool";
import { polygonTool } from "./polygonTool";
import { magicWandTool } from "./magicWandTool";
import { zapTool } from "./zapTool";

/**
 * Edit-Segmentation tool registry. Order matters: the first tool
 * registered becomes the default active tool.
 */

const panTool: Tool = {
  id: "pan",
  label: "Pan",
  shortcut: "a",
  cursor: "grab",
  Icon: Hand,
};

let initialised = false;

export function registerDefaultTools() {
  if (initialised) return;
  initialised = true;
  registerTool(pencilTool);
  registerTool(eyedropperTool);
  registerTool(fillTool);
  registerTool(magicWandTool);
  registerTool(zapTool);
  registerTool(lineTool);
  registerTool(rectTool);
  registerTool(ellipseTool);
  registerTool(ringTool);
  registerTool(starTool);
  registerTool(polygonTool);
  registerTool(panTool);
}
