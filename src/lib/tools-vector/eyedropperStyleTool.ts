import { Pipette } from "lucide-solid";
import { setVectorToolStore, type ClipboardStyle } from "~/stores/vectorToolStore";
import type { VectorTool, VectorToolContext } from "./types";

const HIT_TOL_PX = 8;

/** Eyedropper (I) — click a source shape to capture its fill / stroke
 *  / dash / opacity AND apply that style to every item currently
 *  selected (Illustrator's behaviour). The captured snapshot also
 *  lands in `vectorToolStore.clipboardStyle` for future "Apply style"
 *  actions. */
export const eyedropperStyleTool: VectorTool = {
  id: "vec-eyedropper",
  label: "Eyedropper (style)",
  shortcut: "i",
  cursor: "crosshair",
  Icon: Pipette,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();

    tool.onMouseDown = (e: paper.ToolEvent) => {
      const hit = scope.project.hitTest(e.point, {
        fill: true,
        stroke: true,
        tolerance: HIT_TOL_PX / scope.view.zoom,
      });
      if (!hit || !hit.item) return;
      const source = hit.item;
      const snapshot = captureStyle(source);
      setVectorToolStore("clipboardStyle", snapshot);
      // Apply to every selected item except the source itself.
      for (const it of scope.project.selectedItems) {
        if (it === source) continue;
        applyStyle(scope, it, snapshot);
      }
      ctx.notifySelectionChanged();
    };

    tool.activate();
    return tool;
  },
};

function captureStyle(item: paper.Item): ClipboardStyle {
  const s = item.style;
  return {
    fillColor: s.fillColor ? (s.fillColor as paper.Color).toCSS(false) : null,
    strokeColor: s.strokeColor ? (s.strokeColor as paper.Color).toCSS(false) : null,
    strokeWidth: s.strokeWidth ?? 0,
    strokeCap: (s.strokeCap as string) ?? "butt",
    strokeJoin: (s.strokeJoin as string) ?? "miter",
    dashArray: s.dashArray ? Array.from(s.dashArray) : null,
    opacity: item.opacity ?? 1,
  };
}

function applyStyle(scope: paper.PaperScope, item: paper.Item, style: ClipboardStyle) {
  item.fillColor = style.fillColor ? new scope.Color(style.fillColor) : null;
  item.strokeColor = style.strokeColor ? new scope.Color(style.strokeColor) : null;
  item.strokeWidth = style.strokeWidth;
  // strokeCap / strokeJoin are paper string unions — assigning a
  // plain string at runtime works, the cast is just for the types.
  (item as paper.Item & { strokeCap: string }).strokeCap = style.strokeCap;
  (item as paper.Item & { strokeJoin: string }).strokeJoin = style.strokeJoin;
  item.dashArray = style.dashArray ?? [];
  item.opacity = style.opacity;
}
