import { Hand } from "lucide-solid";
import type { VectorTool, VectorToolContext } from "./types";

/**
 * Hand (H) — drag pans the view. Hold-Space pan is also wired in
 * VectorCanvas at the capture layer; this is the explicit click-and-
 * stay variant.
 *
 * Implementation note: `paper.ToolEvent.point/delta` are in project
 * coordinates that *move with the view*. Translating by them would
 * make the view chase its own tail. We use the raw `event.movementX/Y`
 * (screen-pixel delta) divided by `view.zoom` instead.
 */
export const handTool: VectorTool = {
  id: "vec-hand",
  label: "Hand",
  shortcut: "h",
  cursor: "grab",
  Icon: Hand,
  activate(ctx: VectorToolContext) {
    const { scope } = ctx;
    const tool = new scope.Tool();

    tool.onMouseDrag = (e: paper.ToolEvent) => {
      // `event` is the original DOM event — not in `@types/paper`'s
      // ToolEvent surface, so reach for it via a typed cast.
      const dom = (e as unknown as { event: MouseEvent }).event;
      if (!dom) return;
      const dx = -dom.movementX / scope.view.zoom;
      const dy = -dom.movementY / scope.view.zoom;
      scope.view.center = scope.view.center.add(new scope.Point(dx, dy));
    };

    tool.activate();
    return tool;
  },
};
