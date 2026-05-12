/**
 * Path-level operations for the Vector Editor: Pathfinder (boolean
 * ops), Align / Distribute, Arrange. Pure-ish — every function takes
 * a `paper.PaperScope` so it stays scope-agnostic, mutates items via
 * paper's own API, and returns the result item array (or void for
 * z-order changes).
 *
 * See DECISIONS 055 for the "Key Object" rule and DECISIONS 056 for
 * Trim's per-item subtract loop.
 */

import { project as projectStore } from "~/stores/projectStore";

export type BooleanOp = "unite" | "subtract" | "intersect" | "exclude" | "divide" | "trim";
export type AlignTo = "selection" | "key" | "artboard";
export type AlignAxis = "left" | "centerH" | "right" | "top" | "centerV" | "bottom";
export type DistributeAxis = "horizontal" | "vertical";

function isPathItem(it: paper.Item): it is paper.PathItem {
  return it.className === "Path" || it.className === "CompoundPath";
}

function pathItems(items: paper.Item[]): paper.PathItem[] {
  return items.filter(isPathItem);
}

// ─────────────────────────────────────────────────────────────────────────────
// Pathfinder
// ─────────────────────────────────────────────────────────────────────────────

export function applyBoolean(
  scope: paper.PaperScope,
  selected: paper.Item[],
  op: BooleanOp,
): paper.Item[] {
  const ops = pathItems(selected);
  if (ops.length < 2) return [];

  // Sort by z-order so "first" = bottommost. Booleans are not always
  // commutative (subtract / divide care).
  const sorted = ops.slice().sort((a, b) => a.index - b.index);
  let results: paper.Item[];

  switch (op) {
    case "unite": {
      let r: paper.PathItem = sorted[0]!.clone() as paper.PathItem;
      for (let i = 1; i < sorted.length; i++) {
        const next = r.unite(sorted[i]!);
        r.remove();
        r = next as paper.PathItem;
      }
      results = [r];
      break;
    }
    case "subtract": {
      // Convention: topmost subtracts from bottommost.
      let r: paper.PathItem = sorted[0]!.clone() as paper.PathItem;
      for (let i = 1; i < sorted.length; i++) {
        const next = r.subtract(sorted[i]!);
        r.remove();
        r = next as paper.PathItem;
      }
      results = [r];
      break;
    }
    case "intersect": {
      let r: paper.PathItem = sorted[0]!.clone() as paper.PathItem;
      for (let i = 1; i < sorted.length; i++) {
        const next = r.intersect(sorted[i]!);
        r.remove();
        r = next as paper.PathItem;
      }
      results = [r];
      break;
    }
    case "exclude": {
      let r: paper.PathItem = sorted[0]!.clone() as paper.PathItem;
      for (let i = 1; i < sorted.length; i++) {
        const next = r.exclude(sorted[i]!);
        r.remove();
        r = next as paper.PathItem;
      }
      results = [r];
      break;
    }
    case "divide": {
      // Divide is commutative-enough — paper returns a Group of pieces.
      let cur: paper.Item = sorted[0]!.clone();
      for (let i = 1; i < sorted.length; i++) {
        const next = (cur as paper.PathItem).divide(sorted[i]!);
        cur.remove?.();
        cur = next;
      }
      results = [cur];
      break;
    }
    case "trim": {
      // Top-down: each item gets subtracted by everything above it,
      // so the higher z-order layer "stencils" the ones below. The
      // top item itself is unchanged.
      const out: paper.Item[] = [];
      for (let i = 0; i < sorted.length; i++) {
        let cur: paper.PathItem = sorted[i]!.clone() as paper.PathItem;
        for (let j = i + 1; j < sorted.length; j++) {
          const next = cur.subtract(sorted[j]!);
          cur.remove();
          cur = next as paper.PathItem;
        }
        out.push(cur);
      }
      results = out;
      break;
    }
  }

  // Cleanup originals + select results.
  for (const it of ops) it.remove();
  for (const r of results) r.selected = true;
  void scope;
  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// Align
// ─────────────────────────────────────────────────────────────────────────────

/** Reference bounds for align/distribute given the configured "Align to" mode. */
function referenceBounds(
  scope: paper.PaperScope,
  items: paper.Item[],
  alignTo: AlignTo,
): paper.Rectangle | null {
  if (items.length === 0) return null;
  if (alignTo === "artboard") {
    const w = projectStore.source.width;
    const h = projectStore.source.height;
    if (!w || !h) return null;
    return new scope.Rectangle(new scope.Point(0, 0), new scope.Size(w, h));
  }
  if (alignTo === "key") {
    // Key Object = topmost item in z-order (highest `index`). The
    // master prompt expected last-shift-clicked, but paper doesn't
    // surface click order on `selectedItems`. See DECISIONS 055.
    const key = items.reduce((acc, it) => (it.index > acc.index ? it : acc), items[0]!);
    return key.bounds.clone();
  }
  // Selection — union bounds of every selected item.
  let r = items[0]!.bounds.clone();
  for (let i = 1; i < items.length; i++) r = r.unite(items[i]!.bounds);
  return r;
}

export function applyAlign(
  scope: paper.PaperScope,
  selected: paper.Item[],
  axis: AlignAxis,
  alignTo: AlignTo,
) {
  if (selected.length === 0) return;
  const ref = referenceBounds(scope, selected, alignTo);
  if (!ref) return;
  for (const item of selected) {
    if (alignTo === "key" && item === keyOf(selected)) continue;
    moveAlong(scope, item, axis, ref);
  }
}

function keyOf(items: paper.Item[]): paper.Item | null {
  if (items.length === 0) return null;
  return items.reduce((acc, it) => (it.index > acc.index ? it : acc), items[0]!);
}

function moveAlong(
  scope: paper.PaperScope,
  item: paper.Item,
  axis: AlignAxis,
  ref: paper.Rectangle,
) {
  const b = item.bounds;
  let nx = item.position.x;
  let ny = item.position.y;
  switch (axis) {
    case "left":
      nx += ref.left - b.left;
      break;
    case "centerH":
      nx += ref.center.x - b.center.x;
      break;
    case "right":
      nx += ref.right - b.right;
      break;
    case "top":
      ny += ref.top - b.top;
      break;
    case "centerV":
      ny += ref.center.y - b.center.y;
      break;
    case "bottom":
      ny += ref.bottom - b.bottom;
      break;
  }
  item.position = new scope.Point(nx, ny);
}

// ─────────────────────────────────────────────────────────────────────────────
// Distribute
// ─────────────────────────────────────────────────────────────────────────────

export function applyDistribute(
  scope: paper.PaperScope,
  selected: paper.Item[],
  axis: DistributeAxis,
) {
  if (selected.length < 3) return;
  const sorted = selected.slice().sort((a, b) =>
    axis === "horizontal"
      ? a.bounds.center.x - b.bounds.center.x
      : a.bounds.center.y - b.bounds.center.y,
  );
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const startC = axis === "horizontal" ? first.bounds.center.x : first.bounds.center.y;
  const endC = axis === "horizontal" ? last.bounds.center.x : last.bounds.center.y;
  const step = (endC - startC) / (sorted.length - 1);
  for (let i = 1; i < sorted.length - 1; i++) {
    const target = startC + step * i;
    const item = sorted[i]!;
    const p = item.position;
    item.position =
      axis === "horizontal"
        ? new scope.Point(p.x + (target - item.bounds.center.x), p.y)
        : new scope.Point(p.x, p.y + (target - item.bounds.center.y));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Arrange (z-order)
// ─────────────────────────────────────────────────────────────────────────────

export function bringToFront(items: paper.Item[]) {
  // Process from bottom to top of the current selection so order is
  // preserved among the moved items.
  const sorted = items.slice().sort((a, b) => a.index - b.index);
  for (const it of sorted) it.bringToFront();
}

export function sendToBack(items: paper.Item[]) {
  const sorted = items.slice().sort((a, b) => b.index - a.index);
  for (const it of sorted) it.sendToBack();
}

export function bringForward(items: paper.Item[]) {
  const sorted = items.slice().sort((a, b) => b.index - a.index);
  for (const it of sorted) {
    const parent = it.parent;
    if (!parent) continue;
    const next = parent.children[it.index + 1];
    if (next) it.insertAbove(next);
  }
}

export function sendBackward(items: paper.Item[]) {
  const sorted = items.slice().sort((a, b) => a.index - b.index);
  for (const it of sorted) {
    const parent = it.parent;
    if (!parent) continue;
    if (it.index === 0) continue;
    const prev = parent.children[it.index - 1];
    if (prev) it.insertBelow(prev);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Group / Ungroup / Lock / Hide
// ─────────────────────────────────────────────────────────────────────────────

export function groupSelected(scope: paper.PaperScope, items: paper.Item[]): paper.Group | null {
  if (items.length < 2) return null;
  // paper.Group constructor accepts an items array and reparents them.
  const group = new scope.Group(items);
  for (const it of scope.project.selectedItems) it.selected = false;
  group.selected = true;
  return group;
}

export function ungroupSelected(items: paper.Item[]): paper.Item[] {
  const released: paper.Item[] = [];
  for (const it of items) {
    if (it.className !== "Group") continue;
    const parent = it.parent;
    const children = it.children.slice();
    for (const child of children) {
      parent.addChild(child);
      child.selected = true;
      released.push(child);
    }
    it.remove();
  }
  return released;
}

export function lockSelected(items: paper.Item[]) {
  for (const it of items) {
    it.locked = true;
    it.selected = false;
  }
}

export function unlockAll(scope: paper.PaperScope) {
  for (const it of scope.project.getItems({ recursive: true })) it.locked = false;
}

export function hideSelected(items: paper.Item[]) {
  for (const it of items) {
    it.visible = false;
    it.selected = false;
  }
}

export function showAll(scope: paper.PaperScope) {
  for (const it of scope.project.getItems({ recursive: true })) it.visible = true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Outline mode — swap fill / stroke for a wireframe view
// ─────────────────────────────────────────────────────────────────────────────

const OUTLINE_FLAG = "outlineSavedStyle";

interface SavedStyle {
  fill: string | null;
  stroke: string | null;
  width: number;
}

export function applyOutlineMode(scope: paper.PaperScope, enabled: boolean) {
  const items = scope.project.getItems({ class: scope.Path });
  for (const it of items) {
    const path = it as paper.Path;
    if (enabled) {
      if (path.data && path.data[OUTLINE_FLAG]) continue;
      const saved: SavedStyle = {
        fill: path.fillColor ? (path.fillColor as paper.Color).toCSS(false) : null,
        stroke: path.strokeColor ? (path.strokeColor as paper.Color).toCSS(false) : null,
        width: path.strokeWidth ?? 0,
      };
      path.data = { ...(path.data || {}), [OUTLINE_FLAG]: saved };
      path.fillColor = null;
      path.strokeColor = new scope.Color(0, 0, 0);
      path.strokeWidth = 1 / scope.view.zoom;
    } else {
      const saved = path.data?.[OUTLINE_FLAG] as SavedStyle | undefined;
      if (!saved) continue;
      path.fillColor = saved.fill ? new scope.Color(saved.fill) : null;
      path.strokeColor = saved.stroke ? new scope.Color(saved.stroke) : null;
      path.strokeWidth = saved.width;
      const nextData = { ...(path.data || {}) };
      delete nextData[OUTLINE_FLAG];
      path.data = nextData;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Guides — kept on a dedicated layer that sits above content but never
// participates in selection / export. The layer is identified by name
// so reloads can re-find it.
// ─────────────────────────────────────────────────────────────────────────────

const GUIDE_LAYER_NAME = "__vectoria_guides__";
const GUIDE_DATA_FLAG = "vectoriaGuide";

function ensureGuideLayer(scope: paper.PaperScope): paper.Layer {
  const existing = scope.project.layers.find((l) => l.name === GUIDE_LAYER_NAME);
  if (existing) return existing;
  // Remember which layer was active so we don't redirect future inserts.
  const prev = scope.project.activeLayer;
  const layer = new scope.Layer();
  layer.name = GUIDE_LAYER_NAME;
  if (prev) prev.activate();
  return layer;
}

export function addGuide(
  scope: paper.PaperScope,
  orientation: "horizontal" | "vertical",
  coord: number,
): paper.Path {
  const layer = ensureGuideLayer(scope);
  const w = projectStore.source.width || 4096;
  const h = projectStore.source.height || 4096;
  // Span the artboard with a small overshoot — enough that the guide
  // visually crosses the canvas at any reasonable zoom.
  const path = new scope.Path.Line(
    orientation === "horizontal"
      ? new scope.Point(-w * 4, coord)
      : new scope.Point(coord, -h * 4),
    orientation === "horizontal"
      ? new scope.Point(w * 5, coord)
      : new scope.Point(coord, h * 5),
  );
  path.strokeColor = new scope.Color(0.0, 0.55, 1.0, 0.65);
  path.strokeWidth = 1 / scope.view.zoom;
  // `guide` is a paper.js runtime flag (skipped from hit-tests +
  // export). @types/paper doesn't declare it on Path.Line, so cast.
  (path as paper.Path & { guide: boolean }).guide = true;
  path.locked = false;
  path.data = { ...(path.data || {}), [GUIDE_DATA_FLAG]: { orientation, coord } };
  layer.addChild(path);
  return path;
}

export function setGuidesVisibility(scope: paper.PaperScope, visible: boolean) {
  const layer = scope.project.layers.find((l) => l.name === GUIDE_LAYER_NAME);
  if (!layer) return;
  layer.visible = visible;
}

export function setGuidesLocked(scope: paper.PaperScope, locked: boolean) {
  const layer = scope.project.layers.find((l) => l.name === GUIDE_LAYER_NAME);
  if (!layer) return;
  for (const it of layer.children) it.locked = locked;
}

export function clearGuides(scope: paper.PaperScope) {
  const layer = scope.project.layers.find((l) => l.name === GUIDE_LAYER_NAME);
  if (!layer) return;
  layer.removeChildren();
}

export function getGuides(
  scope: paper.PaperScope,
): Array<{ orientation: "horizontal" | "vertical"; coord: number; item: paper.Path }> {
  const layer = scope.project.layers.find((l) => l.name === GUIDE_LAYER_NAME);
  if (!layer) return [];
  const out: Array<{ orientation: "horizontal" | "vertical"; coord: number; item: paper.Path }> = [];
  for (const it of layer.children) {
    const meta = (it.data as { [k: string]: unknown } | undefined)?.[GUIDE_DATA_FLAG] as
      | { orientation: "horizontal" | "vertical"; coord: number }
      | undefined;
    if (meta) out.push({ orientation: meta.orientation, coord: meta.coord, item: it as paper.Path });
  }
  return out;
}
