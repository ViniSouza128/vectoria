/**
 * In-process clipboard for the Vector Editor. Holds paper.Item
 * clones flagged `insert: false` so they live outside the active
 * project until paste. We also track the last drag delta so Duplicate
 * can repeat the most recent translation.
 *
 * The clipboard is process-local (not OS-level). Cross-window paste
 * lands when we wire the system clipboard in a polish pass.
 */

interface ClipboardState {
  items: paper.Item[];
  /** Last selection-tool drag delta, used by `duplicate` to offset
   *  the new copies. Defaults to a small translation so duplicates
   *  don't sit exactly on top. */
  lastDelta: { x: number; y: number };
}

const state: ClipboardState = {
  items: [],
  lastDelta: { x: 16, y: 16 },
};

export function setLastDelta(dx: number, dy: number) {
  if (dx === 0 && dy === 0) return;
  state.lastDelta = { x: dx, y: dy };
}

export function lastDelta(): { x: number; y: number } {
  return state.lastDelta;
}

export function copy(items: paper.Item[]) {
  // Dispose previous clones so we don't leak paper objects across copies.
  for (const c of state.items) c.remove?.();
  state.items = items.map((it) => it.clone({ insert: false }));
}

export function hasClipboard(): boolean {
  return state.items.length > 0;
}

export function paste(scope: paper.PaperScope, offsetX: number, offsetY: number): paper.Item[] {
  if (state.items.length === 0) return [];
  for (const it of scope.project.selectedItems) it.selected = false;
  const pasted: paper.Item[] = [];
  for (const c of state.items) {
    const fresh = c.clone({ insert: true });
    fresh.position = fresh.position.add(new scope.Point(offsetX, offsetY));
    fresh.selected = true;
    pasted.push(fresh);
  }
  return pasted;
}

export function duplicate(scope: paper.PaperScope, items: paper.Item[]): paper.Item[] {
  if (items.length === 0) return [];
  for (const it of scope.project.selectedItems) it.selected = false;
  const dups: paper.Item[] = [];
  const { x, y } = state.lastDelta;
  for (const it of items) {
    const fresh = it.clone({ insert: true });
    fresh.position = fresh.position.add(new scope.Point(x, y));
    fresh.selected = true;
    dups.push(fresh);
  }
  return dups;
}
