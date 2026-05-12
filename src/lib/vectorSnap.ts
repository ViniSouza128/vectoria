import { snapStore } from "~/stores/snapStore";
import { vectorViewStore } from "~/stores/vectorViewStore";

/**
 * Snap-point helper for the selection drag. Returns the input
 * `target` unchanged unless one of the active snap modes finds a
 * candidate within `thresholdPx / view.zoom`. Each axis snaps
 * independently — a target can snap horizontally and not vertically.
 *
 * Snap targets come from three sources (each gated by a toggle):
 *   - Guides       — magenta lines on the dedicated paper layer
 *   - Grid         — `gridSize` lattice anchored at (0, 0)
 *   - Anchors/Edges — bounding-box anchors of every other item
 *                     visible in the project (centres + 4 corners)
 *
 * The Edges toggle is implemented as "snap to mid-edge points" so
 * the candidate set stays sparse and the inner loop O(n).
 */

export interface SnapResult {
  /** Snapped point (may equal `target` if no snap fired). */
  point: paper.Point;
  /** True when at least one axis snapped — useful to render a smart
   *  guide hint on the canvas. */
  snapped: boolean;
}

export function snapPoint(
  scope: paper.PaperScope,
  target: paper.Point,
  movingItems: paper.Item[],
): SnapResult {
  const tol = snapStore.thresholdPx / Math.max(0.001, scope.view.zoom);
  let snappedX = target.x;
  let snappedY = target.y;
  let bestDx = Infinity;
  let bestDy = Infinity;

  const candidates = collectCandidates(scope, movingItems);

  for (const c of candidates) {
    const dx = Math.abs(c.x - target.x);
    const dy = Math.abs(c.y - target.y);
    if (dx < tol && dx < bestDx) {
      bestDx = dx;
      snappedX = c.x;
    }
    if (dy < tol && dy < bestDy) {
      bestDy = dy;
      snappedY = c.y;
    }
  }

  if (snapStore.toGrid && vectorViewStore.gridSize > 0) {
    const g = vectorViewStore.gridSize;
    const gx = Math.round(target.x / g) * g;
    const gy = Math.round(target.y / g) * g;
    if (Math.abs(gx - target.x) < tol && Math.abs(gx - target.x) < bestDx) {
      snappedX = gx;
    }
    if (Math.abs(gy - target.y) < tol && Math.abs(gy - target.y) < bestDy) {
      snappedY = gy;
    }
  }

  return {
    point: new scope.Point(snappedX, snappedY),
    snapped: snappedX !== target.x || snappedY !== target.y,
  };
}

function collectCandidates(
  scope: paper.PaperScope,
  moving: paper.Item[],
): paper.Point[] {
  const out: paper.Point[] = [];
  const movingSet = new Set(moving);
  const layer = scope.project.activeLayer;
  if (!layer) return out;

  if (snapStore.toAnchors || snapStore.toEdges) {
    for (const item of layer.children) {
      if (movingSet.has(item) || !item.visible || item.locked) continue;
      const b = item.bounds;
      if (snapStore.toAnchors) {
        out.push(b.topLeft, b.topRight, b.bottomLeft, b.bottomRight, b.center);
      }
      if (snapStore.toEdges) {
        out.push(b.leftCenter, b.rightCenter, b.topCenter, b.bottomCenter);
      }
    }
  }

  if (snapStore.toGuides) {
    const guides = layer.getItems({ guide: true });
    for (const g of guides) {
      if (g.className !== "Path") continue;
      const path = g as paper.Path;
      // A guide is a Path.Line with two segments — orientation
      // is decided by which axis the two points share.
      if (path.segments.length === 2) {
        const a = path.segments[0]!.point;
        const b = path.segments[1]!.point;
        if (Math.abs(a.x - b.x) < 0.5) out.push(new scope.Point(a.x, 0));
        if (Math.abs(a.y - b.y) < 0.5) out.push(new scope.Point(0, a.y));
      }
    }
  }

  return out;
}
