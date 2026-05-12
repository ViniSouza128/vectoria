import { registerVectorTool } from "~/stores/vectorToolStore";
import { selectionTool } from "./selectionTool";
import { directSelectionTool } from "./directSelectionTool";
import { handTool } from "./handTool";
import { zoomTool } from "./zoomTool";
import { penTool } from "./penTool";
import { addAnchorTool } from "./addAnchorTool";
import { deleteAnchorTool } from "./deleteAnchorTool";
import { convertAnchorTool } from "./convertAnchorTool";
import { widthTool } from "./widthTool";
import { lineTool } from "./lineTool";
import { rectangleTool } from "./rectangleTool";
import { ellipseTool } from "./ellipseTool";
import { starTool } from "./starTool";
import { polygonTool } from "./polygonTool";
import { eyedropperStyleTool } from "./eyedropperStyleTool";

let initialised = false;

export function registerDefaultVectorTools() {
  if (initialised) return;
  initialised = true;
  registerVectorTool(selectionTool);
  registerVectorTool(directSelectionTool);
  registerVectorTool(penTool);
  registerVectorTool(addAnchorTool);
  registerVectorTool(deleteAnchorTool);
  registerVectorTool(convertAnchorTool);
  registerVectorTool(widthTool);
  registerVectorTool(lineTool);
  registerVectorTool(rectangleTool);
  registerVectorTool(ellipseTool);
  registerVectorTool(starTool);
  registerVectorTool(polygonTool);
  registerVectorTool(eyedropperStyleTool);
  registerVectorTool(handTool);
  registerVectorTool(zoomTool);
}
