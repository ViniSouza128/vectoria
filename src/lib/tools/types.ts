import type { Component } from "solid-js";
import type { Layer, PaletteEntry, SegmentationResult } from "~/lib/ipc";

/**
 * Tool framework shared by every Edit-Segmentation tool (and reused by
 * the Vector Editor in Phase 4). A tool is a pure function-bag — no
 * lifecycle state of its own; everything it needs flows in through
 * `ToolContext`, and its persistent effects land on the project store.
 */

export interface PointerInfo {
  /** Pixel coords in the source image space, NOT screen. */
  x: number;
  y: number;
  /** 0 = main button, 2 = right, etc. */
  button: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

export interface KeyInfo {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** Snapshot of everything a tool needs to mutate the project. */
export interface ToolContext {
  /** The Edit Segmentation canvas the tool draws into. */
  canvas: HTMLCanvasElement;
  /** Current segmentation result (RLE + dimensions). May be null
   *  during the initial empty state. */
  segmentation: SegmentationResult | null;
  /** Frozen palette snapshot. */
  palette: PaletteEntry[];
  /** Palette index currently active in the picker. */
  activeColorIndex: number;
  /** Layer the tool is writing into. */
  activeLayer: Layer | null;
  /** Pencil width, 1..32 px (image space). */
  brushSize: number;
  /** Flood / magic-wand tolerance, 0..50 in Lab Δ. */
  tolerance: number;
  /** AA pass after each stroke (smooths jaggies). */
  useAntiAlias: boolean;
}

export interface Tool {
  id: string;
  label: string;
  /** Letter shortcut (single key) — registered globally in the page. */
  shortcut?: string;
  /** CSS cursor while the tool is active. */
  cursor: string;
  /** Lucide icon component for the palette. */
  Icon: Component<{ size?: number }>;
  onPointerDown?(p: PointerInfo, ctx: ToolContext): void;
  onPointerMove?(p: PointerInfo, ctx: ToolContext): void;
  onPointerUp?(p: PointerInfo, ctx: ToolContext): void;
  /** Pointer hover (no button down) — used for tools with live preview
   *  even before a drag starts (Zap). */
  onPointerHover?(p: PointerInfo, ctx: ToolContext): void;
  onKey?(k: KeyInfo, ctx: ToolContext): void;
  /** Called on ESC or active-tool change while a drag is in flight. */
  onCancel?(): void;
}
