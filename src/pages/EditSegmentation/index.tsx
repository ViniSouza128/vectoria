import { Show, onMount, type Component } from "solid-js";
import { createZoomPan, type ZoomPanApi } from "~/lib/zoomPan";
import {
  ChevronLeft,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
  Undo2,
  Redo2,
  RotateCcw,
} from "lucide-solid";
import { project } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { toolStore, setToolStore, setActiveTool, clearSelection } from "~/stores/toolStore";
import { registerDefaultTools } from "~/lib/tools/register";
import { useShortcut } from "~/lib/shortcuts";
import { ToolPalette } from "~/components/Panels/ToolPalette";
import { LayersPanel } from "~/components/Panels/LayersPanel";
import { PropertiesPanel } from "~/components/Panels/PropertiesPanel";
import { t } from "~/i18n";
import {
  history,
  pushOp,
  undo as historyUndo,
  redo as historyRedo,
} from "~/stores/historyStore";
import { applyDiff, type DiffOp } from "~/lib/tools/diff";
import { commitDense, getDenseGrid } from "~/lib/editing";
import { recolourSelection, translateSelection } from "~/lib/tools/magicWandTool";
import { Canvas } from "./Canvas";
import {
  addLayer,
  deleteLayer,
  duplicateLayer,
  ensureBaseLayers,
  mergeDown,
  reorderLayer,
} from "./layerOps";

const TOOL_LETTERS = ["a", "d", "f", "x", "c", "l", "r", "e", "o", "t", "y", "w"] as const;

export const EditSegmentationPage: Component = () => {
  let canvasEl: HTMLElement | undefined;

  const zp = createZoomPan({
    containerRef: () => canvasEl ?? null,
    imgWidth: () => project.segmentation?.width ?? project.source.width ?? 1,
    imgHeight: () => project.segmentation?.height ?? project.source.height ?? 1,
  });

  onMount(() => {
    registerDefaultTools();
    ensureBaseLayers();
  });

  for (const letter of TOOL_LETTERS) {
    useShortcut(letter, () => {
      const tool = Object.values(toolStore.registry).find((tt) => tt.shortcut === letter);
      if (tool) setActiveTool(tool.id);
    });
  }

  useShortcut("[", () => setToolStore("brushSize", (n) => Math.max(1, n - 1)));
  useShortcut("]", () => setToolStore("brushSize", (n) => Math.min(32, n + 1)));

  useShortcut("ctrl+z", () => doUndo());
  useShortcut("ctrl+y", () => doRedo());
  useShortcut("ctrl+shift+z", () => doRedo());

  useShortcut("ctrl+j", () => {
    if (project.layerStack.activeId) duplicateLayer(project.layerStack.activeId);
  });
  useShortcut("ctrl+e", () => {
    if (project.layerStack.activeId) mergeDown(project.layerStack.activeId);
  });
  useShortcut("tab", () => setToolStore("layersPanelOpen", (v) => !v));

  useShortcut("escape", () => cancelActiveTool());

  useShortcut("delete", () => deleteSelectionContents());
  useShortcut("arrowleft", () => translateSelectionIfAny(-1, 0));
  useShortcut("arrowright", () => translateSelectionIfAny(1, 0));
  useShortcut("arrowup", () => translateSelectionIfAny(0, -1));
  useShortcut("arrowdown", () => translateSelectionIfAny(0, 1));

  const activeCursor = () => {
    const id = toolStore.activeToolId;
    if (!id) return "default";
    return toolStore.registry[id]?.cursor ?? "default";
  };

  return (
    <div class="flex h-full min-h-0 flex-col">
      <Header onUndo={doUndo} onRedo={doRedo} />
      <div class="flex min-h-0 flex-1 gap-3 p-3">
        <ToolPalette />
        <Canvas
          cursor={activeCursor()}
          bindRef={(el) => (canvasEl = el)}
          onPointerDown={(e) => onPointerDown(e, canvasEl, zp)}
          onPointerMove={(e) => onPointerMove(e, canvasEl, zp)}
          onPointerUp={(e) => onPointerUp(e, canvasEl, zp)}
          onPointerLeave={() => setToolStore("hover", null)}
          zp={zp}
        />
        <Show when={toolStore.layersPanelOpen}>
          <div class="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto">
            <PropertiesPanel />
            <div class="min-h-0 flex-1">
              <LayersPanel
                onAdd={addLayer}
                onDuplicate={duplicateLayer}
                onMergeDown={mergeDown}
                onDelete={deleteLayer}
                onReorder={reorderLayer}
              />
            </div>
          </div>
        </Show>
      </div>
      <Footer />
    </div>
  );
};

const Header: Component<{ onUndo: () => void; onRedo: () => void }> = (props) => {
  const togglePanel = () => setToolStore("layersPanelOpen", (v) => !v);
  const canUndo = () => history.segmentation.past.length > 0;
  const canRedo = () => history.segmentation.future.length > 0;
  return (
    <header
      class="flex items-center gap-2 border-b px-4 py-2"
      style={{ "border-color": "var(--vm-border)" }}
    >
      <h1 class="text-sm font-semibold">{t("editSegmentation.title")}</h1>
      <div class="mx-2 h-4 w-px" style={{ "background-color": "var(--vm-border)" }} />
      <HeaderButton title="Undo (Ctrl+Z)" Icon={Undo2} disabled={!canUndo()} onClick={props.onUndo} />
      <HeaderButton title="Redo (Ctrl+Y)" Icon={Redo2} disabled={!canRedo()} onClick={props.onRedo} />
      <HeaderButton title="Revert (T)" Icon={RotateCcw} disabled />
      <div class="flex-1" />
      <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        12 tools live · ESC cancels drag · Shift for shape constraints
      </span>
      <button
        type="button"
        onClick={togglePanel}
        class="ml-2 grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors"
        style={{ color: "var(--vm-text-muted)" }}
        title={toolStore.layersPanelOpen ? "Hide panel (Tab)" : "Show panel (Tab)"}
        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
      >
        {toolStore.layersPanelOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
      </button>
    </header>
  );
};

const HeaderButton: Component<{
  title: string;
  Icon: Component<{ size?: number }>;
  disabled?: boolean;
  onClick?: () => void;
}> = (props) => (
  <button
    type="button"
    disabled={props.disabled}
    onClick={props.onClick}
    title={props.title}
    class="grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    style={{ color: "var(--vm-text-muted)" }}
    onMouseEnter={(e) => {
      if (!props.disabled) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
    }}
    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
  >
    <props.Icon size={14} />
  </button>
);

const Footer: Component = () => (
  <footer
    class="flex items-center justify-between border-t px-6 py-3"
    style={{ "border-color": "var(--vm-border)" }}
  >
    <button
      type="button"
      onClick={() => setUiStore("currentPage", "image-segmentation")}
      class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <ChevronLeft size={14} />
      Voltar para Segmentação
    </button>
    <button
      type="button"
      onClick={() => setUiStore("currentPage", "path-smoothing")}
      class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium"
      style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
    >
      Continuar para Suavização
      <ChevronRight size={14} />
    </button>
  </footer>
);

// === Pointer event dispatch =================================================

function activeTool() {
  const id = toolStore.activeToolId;
  return id ? toolStore.registry[id] : null;
}

function buildPointerInfo(e: PointerEvent, coords: { x: number; y: number }) {
  return {
    x: coords.x,
    y: coords.y,
    button: e.button,
    shiftKey: e.shiftKey,
    ctrlKey: e.ctrlKey,
    altKey: e.altKey,
  };
}

function ctxFromState() {
  const activeLayer =
    project.layerStack.layers.find((l) => l.id === project.layerStack.activeId) ?? null;
  return {
    canvas: null as unknown as HTMLCanvasElement,
    segmentation: project.segmentation,
    palette: project.palette,
    activeColorIndex: project.paletteUi.selectedIndex ?? 0,
    activeLayer,
    brushSize: toolStore.brushSize,
    tolerance: toolStore.tolerance,
    useAntiAlias: toolStore.useAntiAlias,
  };
}

function onPointerDown(e: PointerEvent, container: HTMLElement | undefined, zp: ZoomPanApi) {
  if (!container) return;
  if (e.button !== 0) return;
  if (zp.state.spaceHeld() || zp.state.panning()) return;
  const seg = project.segmentation;
  if (!seg) return;
  const tool = activeTool();
  if (!tool) return;
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  const coords = zp.screenToImage(e.clientX, e.clientY, container, seg.width, seg.height);
  if (!coords) return;
  tool.onPointerDown?.(buildPointerInfo(e, { x: coords.ix, y: coords.iy }), ctxFromState());
}

function onPointerMove(e: PointerEvent, container: HTMLElement | undefined, zp: ZoomPanApi) {
  if (!container) return;
  if (zp.state.panning()) return;
  const seg = project.segmentation;
  if (!seg) return;
  const tool = activeTool();
  if (!tool) return;
  const coords = zp.screenToImage(e.clientX, e.clientY, container, seg.width, seg.height);
  if (!coords) {
    setToolStore("hover", null);
    return;
  }
  const xy = { x: coords.ix, y: coords.iy };
  const info = buildPointerInfo(e, xy);
  if (e.buttons === 0) {
    tool.onPointerHover?.(info, ctxFromState());
    if (tool.id === "zap") setToolStore("hover", xy);
    return;
  }
  tool.onPointerMove?.(info, ctxFromState());
}

function onPointerUp(e: PointerEvent, container: HTMLElement | undefined, zp: ZoomPanApi) {
  if (!container) return;
  if (zp.state.panning()) return;
  const seg = project.segmentation;
  if (!seg) return;
  const tool = activeTool();
  if (!tool) return;
  (e.currentTarget as Element).releasePointerCapture(e.pointerId);
  const coords = zp.screenToImage(e.clientX, e.clientY, container, seg.width, seg.height);
  if (!coords) {
    tool.onCancel?.();
    return;
  }
  tool.onPointerUp?.(buildPointerInfo(e, { x: coords.ix, y: coords.iy }), ctxFromState());
}

function cancelActiveTool() {
  activeTool()?.onCancel?.();
  if (toolStore.selection.pixels) clearSelection();
}

function deleteSelectionContents() {
  const sel = toolStore.selection;
  if (!sel.pixels || sel.pixels.length === 0) return;
  // Treat palette[0] as the "background" colour for Delete semantics.
  recolourSelection(0);
  clearSelection();
}

function translateSelectionIfAny(dx: number, dy: number) {
  const sel = toolStore.selection;
  if (!sel.pixels || sel.pixels.length === 0) return;
  translateSelection(dx, dy);
}

function doUndo() {
  const op = historyUndo("segmentation");
  if (!op) return;
  const grid = getDenseGrid();
  if (!grid) return;
  applyDiff(grid.dense, grid.w, op.payload as DiffOp, false);
  commitDense(grid.dense, grid.w, grid.h);
}

function doRedo() {
  const op = historyRedo("segmentation");
  if (!op) return;
  const grid = getDenseGrid();
  if (!grid) return;
  applyDiff(grid.dense, grid.w, op.payload as DiffOp, true);
  commitDense(grid.dense, grid.w, grid.h);
}

// Quiet lints for unused imports kept here for future code paths.
void pushOp;
