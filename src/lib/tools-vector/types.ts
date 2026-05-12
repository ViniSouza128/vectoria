import type { Component } from "solid-js";

/**
 * Vector-editor tool. paper.js owns the heavy lifting (hit-testing,
 * Item state, selection rendering); this interface is a thin
 * activation contract — `activate` wires up a `paper.Tool` and binds
 * its handlers; `deactivate` tears them down.
 *
 * paper's TypeScript surface from `@types/paper` ships as an ambient
 * namespace, so we reference its types by qualified name without
 * an explicit `import` (TS 6 flags type-only namespace imports as
 * unused when the only references are namespace lookups).
 */
export type VectorScope = paper.PaperScope;
export type VectorPaperTool = paper.Tool;

export interface VectorToolContext {
  scope: VectorScope;
  /** Pushed by the tool whenever the selection set changes — the
   *  Properties panel reads `selectionCount` / `selectionBounds`
   *  from the same store. */
  notifySelectionChanged(): void;
}

export interface VectorTool {
  id: string;
  label: string;
  shortcut?: string;
  cursor: string;
  Icon: Component<{ size?: number }>;
  /** Called when the tool becomes active. Must call `tool.activate()`
   *  on a freshly-built `paper.Tool` (or set the scope's `tool`
   *  property) so paper routes pointer events to its handlers. */
  activate(ctx: VectorToolContext): VectorPaperTool;
  /** Optional teardown. The shared `paper.Tool.remove()` happens in
   *  the framework; tools that allocated transient overlays / signals
   *  clean them up here. */
  deactivate?(ctx: VectorToolContext): void;
}
