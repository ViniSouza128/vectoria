import { project } from "~/stores/projectStore";
import { TRANSPARENT_LABEL } from "~/lib/paletteHelpers";

/**
 * Resolve the user's active palette selection to the u8 label that
 * actually gets written into the dense grid.
 *
 *   - Solid entry        → its palette index
 *   - Transparent entry  → `TRANSPARENT_LABEL` (255)
 *   - No selection       → 0 (first palette entry)
 */
export function activePaintLabel(): number {
  const idx = project.paletteUi.selectedIndex;
  if (idx === null || idx < 0 || idx >= project.palette.length) return 0;
  const entry = project.palette[idx]!;
  if (entry.kind === "transparent") return TRANSPARENT_LABEL;
  return idx;
}
