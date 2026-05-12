import {
  For,
  Show,
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  type Component,
} from "solid-js";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  Settings2,
} from "lucide-solid";
import { Popover } from "@kobalte/core/popover";
import { Slider } from "@kobalte/core/slider";
import { project, setProject } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { useShortcut } from "~/lib/shortcuts";
import {
  listVectorTools,
  setActiveVectorTool,
  setVectorToolStore,
  vectorToolStore,
} from "~/stores/vectorToolStore";
import { vectorViewStore, setVectorViewStore, bumpViewTick } from "~/stores/vectorViewStore";
import { snapStore, setSnapStore } from "~/stores/snapStore";
import { registerDefaultVectorTools } from "~/lib/tools-vector/register";
import type { VectorTool } from "~/lib/tools-vector/types";
import { VectorCanvas, type VectorCanvasApi } from "~/components/Canvas/VectorCanvas";
import { VectorRulers } from "~/components/Canvas/VectorRulers";
import { VectorGrid } from "~/components/Canvas/VectorGrid";
import { VectorPropertiesPanel } from "~/components/Panels/VectorPropertiesPanel";
import { VectorMenubar, type MenuGroup, compact } from "~/components/Layout/Menubar";
import {
  bringForward,
  bringToFront,
  sendBackward,
  sendToBack,
  groupSelected,
  ungroupSelected,
  lockSelected,
  unlockAll,
  hideSelected,
  showAll,
  applyOutlineMode,
  addGuide,
  setGuidesVisibility,
  setGuidesLocked,
  clearGuides,
  applyBoolean,
  applyAlign,
  applyDistribute,
  type AlignAxis,
  type AlignTo,
} from "~/lib/vectorOps";
import { copy, paste, duplicate, hasClipboard } from "~/lib/vectorClipboard";
import { t } from "~/i18n";
import { Tooltip } from "~/components/Common/Tooltip";
import { getShortcutCombo } from "~/lib/shortcuts";

const RULER_SIZE = 18;

export const VectorEditorPage: Component = () => {
  const [api, setApi] = createSignal<VectorCanvasApi | null>(null);
  const [canvasZoneSize, setCanvasZoneSize] = createSignal({ width: 0, height: 0 });
  const tools = (): VectorTool[] => listVectorTools();
  let activePaperTool: paper.Tool | null = null;
  let canvasZoneEl: HTMLDivElement | undefined;
  let canvasZoneResizeObserver: ResizeObserver | undefined;

  onMount(() => {
    registerDefaultVectorTools();
    if (canvasZoneEl) {
      const measure = () => {
        if (!canvasZoneEl) return;
        const r = canvasZoneEl.getBoundingClientRect();
        setCanvasZoneSize({ width: r.width, height: r.height });
      };
      measure();
      canvasZoneResizeObserver = new ResizeObserver(measure);
      canvasZoneResizeObserver.observe(canvasZoneEl);
    }
  });

  const refreshSelection = () => {
    const a = api();
    if (!a) {
      setVectorToolStore("selectionCount", 0);
      setVectorToolStore("selectionBounds", null);
      return;
    }
    const items = a.getSelection();
    setVectorToolStore("selectionCount", items.length);
    if (items.length === 0) {
      setVectorToolStore("selectionBounds", null);
      return;
    }
    let bounds: paper.Rectangle | null = null;
    for (const it of items) {
      const b = it.bounds;
      bounds = bounds ? bounds.unite(b) : b;
    }
    if (!bounds) {
      setVectorToolStore("selectionBounds", null);
      return;
    }
    setVectorToolStore("selectionBounds", {
      x: bounds.x,
      y: bounds.y,
      w: bounds.width,
      h: bounds.height,
    });
  };

  // Switch the active paper.Tool whenever the user picks a different
  // tool from the palette or via shortcut.
  createEffect(() => {
    const id = vectorToolStore.activeToolId;
    const a = api();
    if (!id || !a) return;
    const tool = vectorToolStore.registry[id];
    if (!tool) return;
    if (activePaperTool) {
      try {
        activePaperTool.remove();
      } catch {
        /* tool already gone */
      }
      activePaperTool = null;
    }
    activePaperTool = tool.activate({
      scope: a.scope,
      notifySelectionChanged: refreshSelection,
    });
  });

  for (const t of [
    "v", "a", "p", "h", "z",
    "shift+c", "shift+w",
    "\\", "m", "l", "shift+s", "shift+p", "i",
  ]) {
    useShortcut(t, () => {
      const tool = listVectorTools().find((tt) => tt.shortcut === t);
      if (tool) setActiveVectorTool(tool.id);
    });
  }

  // `+` / `-` come in several forms across keyboards (unshifted on
  // numpads, Shift+= / Shift+- on alphanumerics, etc.). Bind every
  // plausible combo to the same tool — `normalize()` in
  // `lib/shortcuts.ts` produces the strings on the right.
  for (const c of ["+", "=", "shift++", "shift+="]) {
    useShortcut(c, () => setActiveVectorTool("vec-add-anchor"));
  }
  for (const c of ["-", "_", "shift+-", "shift+_"]) {
    useShortcut(c, () => setActiveVectorTool("vec-delete-anchor"));
  }

  useShortcut("ctrl+0", () => api()?.fit());
  useShortcut("escape", () => {
    const a = api();
    if (!a) return;
    for (const it of a.getSelection()) it.selected = false;
    refreshSelection();
  });

  // Arrange (Ctrl+]/[, Ctrl+Shift+]/[)
  useShortcut("ctrl+]", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    bringForward(sel);
    refreshSelection();
  });
  useShortcut("ctrl+[", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    sendBackward(sel);
    refreshSelection();
  });
  useShortcut("ctrl+shift+]", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    bringToFront(sel);
    refreshSelection();
  });
  useShortcut("ctrl+shift+[", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    sendToBack(sel);
    refreshSelection();
  });

  // View toggles.
  useShortcut("ctrl+r", () => setVectorViewStore("rulers", (v) => !v));
  useShortcut("ctrl+'", () => setVectorViewStore("grid", (v) => !v));
  useShortcut("ctrl+shift+'", () => setSnapStore("toGrid", (v) => !v));
  useShortcut("ctrl+y", () => {
    const a = api();
    if (!a) return;
    const next = !vectorViewStore.outlineMode;
    setVectorViewStore("outlineMode", next);
    applyOutlineMode(a.scope, next);
    bumpViewTick();
  });
  useShortcut("ctrl+;", () => {
    const a = api();
    if (!a) return;
    const next = !vectorViewStore.guidesVisible;
    setVectorViewStore("guidesVisible", next);
    setGuidesVisibility(a.scope, next);
    bumpViewTick();
  });
  useShortcut("ctrl+alt+;", () => {
    const a = api();
    if (!a) return;
    const next = !vectorViewStore.guidesLocked;
    setVectorViewStore("guidesLocked", next);
    setGuidesLocked(a.scope, next);
  });
  useShortcut("ctrl+alt+g", () => {
    const a = api();
    if (!a) return;
    clearGuides(a.scope);
    bumpViewTick();
  });

  // Object — Group / Lock / Hide.
  useShortcut("ctrl+g", () => {
    const a = api();
    const sel = a?.getSelection() ?? [];
    if (!a || sel.length < 2) return;
    groupSelected(a.scope, sel);
    refreshSelection();
  });
  useShortcut("ctrl+shift+g", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    ungroupSelected(sel);
    refreshSelection();
  });
  useShortcut("ctrl+2", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    lockSelected(sel);
    refreshSelection();
  });
  useShortcut("ctrl+alt+2", () => {
    const a = api();
    if (!a) return;
    unlockAll(a.scope);
    refreshSelection();
  });
  useShortcut("ctrl+3", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    hideSelected(sel);
    refreshSelection();
  });
  useShortcut("ctrl+alt+3", () => {
    const a = api();
    if (!a) return;
    showAll(a.scope);
    refreshSelection();
  });

  // Clipboard.
  useShortcut("ctrl+c", () => {
    const sel = api()?.getSelection() ?? [];
    if (sel.length === 0) return;
    copy(sel);
  });
  useShortcut("ctrl+v", () => {
    const a = api();
    if (!a) return;
    paste(a.scope, 16, 16);
    refreshSelection();
  });
  useShortcut("ctrl+shift+v", () => {
    const a = api();
    if (!a) return;
    paste(a.scope, 0, 0);
    refreshSelection();
  });
  useShortcut("ctrl+d", () => {
    const a = api();
    const sel = a?.getSelection() ?? [];
    if (!a || sel.length === 0) return;
    duplicate(a.scope, sel);
    refreshSelection();
  });

  const onPointerMove = (e: PointerEvent) => {
    const a = api();
    if (!a) return;
    const canvas = (e.currentTarget as HTMLElement).querySelector("canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;
    if (vx < 0 || vy < 0 || vx > rect.width || vy > rect.height) {
      setVectorToolStore("cursor", null);
      return;
    }
    const pt = a.scope.view.viewToProject(new a.scope.Point(vx, vy));
    setVectorToolStore("cursor", { x: pt.x, y: pt.y });
  };

  onCleanup(() => {
    if (activePaperTool) {
      try {
        activePaperTool.remove();
      } catch {
        /* swallow */
      }
      activePaperTool = null;
    }
    canvasZoneResizeObserver?.disconnect();
    canvasZoneResizeObserver = undefined;
    setVectorToolStore("cursor", null);
  });

  const onDropGuide = (orientation: "horizontal" | "vertical", coord: number) => {
    const a = api();
    if (!a) return;
    addGuide(a.scope, orientation, coord);
    bumpViewTick();
  };

  const menuGroups = (): MenuGroup[] => buildMenuGroups({
    api: api(),
    refreshSelection,
    onBackHome: () => setUiStore("currentPage", "path-smoothing"),
    onCommit: () => exportToProject(api()),
  });

  return (
    <div class="flex h-full min-h-0 flex-col">
      <VectorMenubar groups={menuGroups()} />
      <TopBar onFit={() => api()?.fit()} onExport={() => exportToProject(api())} />
      <div class="flex min-h-0 flex-1 gap-2 p-2">
        <ToolPalette tools={tools()} />
        <div
          ref={canvasZoneEl!}
          class="relative min-h-0 flex-1 overflow-hidden rounded-md border"
          style={{ "border-color": "var(--vm-border)" }}
          onPointerMove={onPointerMove}
        >
          <Show
            when={project.vector && project.source.width && project.source.height}
            fallback={
              <div
                class="grid h-full place-items-center text-sm"
                style={{ color: "var(--vm-text-faint)" }}
              >
                {t("vectorEditor.noVector")}
              </div>
            }
          >
            <div
              class="absolute inset-0"
              style={{
                "padding-top": vectorViewStore.rulers ? `${RULER_SIZE}px` : "0",
                "padding-left": vectorViewStore.rulers ? `${RULER_SIZE}px` : "0",
              }}
            >
              <div class="relative h-full w-full">
                <VectorCanvas
                  initialSvg={project.vector!.svg}
                  width={project.source.width}
                  height={project.source.height}
                  onReady={setApi}
                />
                <VectorGrid
                  api={api()}
                  width={Math.max(0, canvasZoneSize().width - (vectorViewStore.rulers ? RULER_SIZE : 0))}
                  height={Math.max(0, canvasZoneSize().height - (vectorViewStore.rulers ? RULER_SIZE : 0))}
                />
              </div>
            </div>
            <VectorRulers
              api={api()}
              width={Math.max(0, canvasZoneSize().width - RULER_SIZE)}
              height={Math.max(0, canvasZoneSize().height - RULER_SIZE)}
              onDropGuide={onDropGuide}
            />
          </Show>
        </div>
        <div class="h-full w-72 shrink-0">
          <VectorPropertiesPanel api={api()} onChange={refreshSelection} />
        </div>
      </div>
      <BottomBar
        zoomIn={() => api()?.zoomBy(1.4)}
        zoomOut={() => api()?.zoomBy(1 / 1.4)}
        fit={() => api()?.fit()}
      />
      <Footer />
    </div>
  );
};

const TOOLS_WITH_OPTIONS = new Set(["vec-rect", "vec-star", "vec-polygon"]);

const TopBar: Component<{ onFit: () => void; onExport: () => void }> = (props) => (
  <header
    class="flex items-center gap-3 border-b px-4 py-2"
    style={{ "border-color": "var(--vm-border)" }}
  >
    <h1 class="text-sm font-semibold">{t("vectorEditor.title")}</h1>
    <div class="mx-2 h-4 w-px" style={{ "background-color": "var(--vm-border)" }} />
    <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
      {t("vectorEditor.artboard")}{" "}
      <span class="tabular-nums" style={{ color: "var(--vm-text)" }}>
        {project.source.width}×{project.source.height}
      </span>
    </span>
    <Show when={vectorToolStore.activeToolId && TOOLS_WITH_OPTIONS.has(vectorToolStore.activeToolId)}>
      <ToolOptionsPopover />
    </Show>
    <div class="flex-1" />
    <span class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
      {t("vectorEditor.phaseStatus")}
    </span>
    <button
      type="button"
      onClick={props.onFit}
      title={t("vectorEditor.fitTooltip")}
      class="grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors"
      style={{ color: "var(--vm-text-muted)" }}
      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
    >
      <Maximize2 size={14} />
    </button>
    <button
      type="button"
      onClick={props.onExport}
      title={t("vectorEditor.commitTooltip")}
      class="flex h-7 cursor-pointer items-center gap-1 rounded px-2 text-xs"
      style={{ "background-color": "var(--vm-surface)", color: "var(--vm-text)" }}
    >
      <Download size={12} />
      {t("vectorEditor.commitToProject")}
    </button>
  </header>
);

const ToolPalette: Component<{ tools: VectorTool[] }> = (props) => (
  <aside
    class="flex h-full w-12 shrink-0 flex-col gap-0.5 rounded-md border p-1"
    style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
  >
    <For each={props.tools}>{(tool) => <ToolButton tool={tool} />}</For>
  </aside>
);

const ToolButton: Component<{ tool: VectorTool }> = (props) => {
  const active = () => vectorToolStore.activeToolId === props.tool.id;
  // Live shortcut from the registry — flips if the user rebinds in
  // Settings → Keyboard. `tool.id` already matches the registry id.
  const liveShortcut = () => getShortcutCombo(props.tool.id) ?? props.tool.shortcut ?? "";
  return (
    <Tooltip label={props.tool.label} shortcut={props.tool.id} placement="right">
      <button
        type="button"
        onClick={() => setActiveVectorTool(props.tool.id)}
        class="relative grid h-10 w-10 cursor-pointer place-items-center rounded transition-colors"
        style={{
          "background-color": active() ? "var(--vm-accent)" : "transparent",
          color: active() ? "var(--vm-accent-fg)" : "var(--vm-text-muted)",
        }}
        onMouseEnter={(e) => {
          if (!active()) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
        }}
        onMouseLeave={(e) => {
          if (!active()) e.currentTarget.style.backgroundColor = "transparent";
        }}
      >
        <props.tool.Icon size={16} />
        {liveShortcut() ? (
          <span
            class="absolute right-1 bottom-0.5 text-[8px] font-mono"
            style={{ color: active() ? "var(--vm-accent-fg)" : "var(--vm-text-faint)" }}
          >
            {liveShortcut().toUpperCase()}
          </span>
        ) : null}
      </button>
    </Tooltip>
  );
};


const ToolOptionsPopover: Component = () => {
  const id = () => vectorToolStore.activeToolId;
  const label = () => {
    switch (id()) {
      case "vec-rect":
        return `Rectangle · radius ${vectorToolStore.rectCornerRadius}`;
      case "vec-star":
        return `Star · ${vectorToolStore.starPoints} pts · inner ${vectorToolStore.starInnerRatio.toFixed(2)}`;
      case "vec-polygon":
        return `Polygon · ${vectorToolStore.polygonSides} sides`;
      default:
        return "Tool options";
    }
  };
  return (
    <Popover gutter={4}>
      <Popover.Trigger
        class="flex h-7 cursor-pointer items-center gap-1.5 rounded border px-2 text-[11px]"
        style={{
          "background-color": "var(--vm-surface)",
          "border-color": "var(--vm-border)",
          color: "var(--vm-text)",
        }}
      >
        <Settings2 size={11} />
        {label()}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          class="z-50 w-64 rounded-lg border p-3 shadow-md"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            "box-shadow": "var(--vm-shadow)",
          }}
        >
          <Show when={id() === "vec-rect"}>
            <OptionRow label={`Corner radius (${vectorToolStore.rectCornerRadius})`}>
              <OptionSlider
                min={0}
                max={64}
                value={vectorToolStore.rectCornerRadius}
                onChange={(n) => setVectorToolStore("rectCornerRadius", n)}
              />
            </OptionRow>
          </Show>
          <Show when={id() === "vec-star"}>
            <OptionRow label={`Points (${vectorToolStore.starPoints})`}>
              <OptionSlider
                min={3}
                max={20}
                value={vectorToolStore.starPoints}
                onChange={(n) => setVectorToolStore("starPoints", n)}
              />
            </OptionRow>
            <OptionRow label={`Inner radius ratio (${vectorToolStore.starInnerRatio.toFixed(2)})`}>
              <Slider
                minValue={0.1}
                maxValue={0.9}
                step={0.05}
                value={[vectorToolStore.starInnerRatio]}
                onChange={(v) => setVectorToolStore("starInnerRatio", v[0] ?? 0.5)}
                class="relative flex select-none touch-none items-center"
              >
                <Slider.Track class="relative h-1.5 grow rounded-full" style={{ "background-color": "var(--vm-surface-hover)" }}>
                  <Slider.Fill class="absolute h-full rounded-full" style={{ "background-color": "var(--vm-accent)" }} />
                  <Slider.Thumb
                    class="absolute -top-1.5 block h-4 w-4 rounded-full border-2 outline-none"
                    style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-accent)" }}
                  >
                    <Slider.Input />
                  </Slider.Thumb>
                </Slider.Track>
              </Slider>
            </OptionRow>
          </Show>
          <Show when={id() === "vec-polygon"}>
            <OptionRow label={`Sides (${vectorToolStore.polygonSides})`}>
              <OptionSlider
                min={3}
                max={12}
                value={vectorToolStore.polygonSides}
                onChange={(n) => setVectorToolStore("polygonSides", n)}
              />
            </OptionRow>
          </Show>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
};

const OptionRow: Component<{ label: string; children: any }> = (props) => (
  <section class="flex flex-col gap-1.5 py-1">
    <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>{props.label}</span>
    {props.children}
  </section>
);

const OptionSlider: Component<{ min: number; max: number; value: number; onChange: (n: number) => void }> = (
  props,
) => (
  <Slider
    minValue={props.min}
    maxValue={props.max}
    step={1}
    value={[props.value]}
    onChange={(v) => props.onChange(v[0] ?? props.min)}
    class="relative flex select-none touch-none items-center"
  >
    <Slider.Track class="relative h-1.5 grow rounded-full" style={{ "background-color": "var(--vm-surface-hover)" }}>
      <Slider.Fill class="absolute h-full rounded-full" style={{ "background-color": "var(--vm-accent)" }} />
      <Slider.Thumb
        class="absolute -top-1.5 block h-4 w-4 rounded-full border-2 outline-none"
        style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-accent)" }}
      >
        <Slider.Input />
      </Slider.Thumb>
    </Slider.Track>
  </Slider>
);

const BottomBar: Component<{ zoomIn: () => void; zoomOut: () => void; fit: () => void }> = (props) => {
  const cursor = () => vectorToolStore.cursor;
  return (
    <div
      class="flex items-center gap-2 border-t px-3 py-1.5 text-[11px]"
      style={{ "border-color": "var(--vm-border)", color: "var(--vm-text-muted)" }}
    >
      <button
        type="button"
        onClick={props.zoomOut}
        title="Zoom out"
        class="grid h-6 w-6 cursor-pointer place-items-center rounded"
      >
        <ZoomOut size={12} />
      </button>
      <button
        type="button"
        onClick={props.fit}
        title="Fit"
        class="grid h-6 w-6 cursor-pointer place-items-center rounded"
      >
        <Maximize2 size={12} />
      </button>
      <button
        type="button"
        onClick={props.zoomIn}
        title="Zoom in"
        class="grid h-6 w-6 cursor-pointer place-items-center rounded"
      >
        <ZoomIn size={12} />
      </button>
      <div class="flex-1" />
      <Show when={cursor()}>
        {(c) => (
          <>
            <span class="tabular-nums">
              x={c().x.toFixed(0)} y={c().y.toFixed(0)}
            </span>
            <Show when={project.source.width && project.source.height}>
              <span class="mx-1">·</span>
              <span class="tabular-nums">
                {((c().x / project.source.width) * 100).toFixed(1)}% /{" "}
                {((c().y / project.source.height) * 100).toFixed(1)}%
              </span>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
};

const Footer: Component = () => (
  <footer
    class="flex items-center justify-between border-t px-6 py-3"
    style={{ "border-color": "var(--vm-border)" }}
  >
    <button
      type="button"
      onClick={() => setUiStore("currentPage", "path-smoothing")}
      class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <ChevronLeft size={14} />
      {t("vectorEditor.backToPathSmoothing")}
    </button>
    <button
      type="button"
      onClick={() => setUiStore("currentPage", "export-result")}
      class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium"
      style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
    >
      {t("vectorEditor.continueToExport")}
      <ChevronRight size={14} />
    </button>
  </footer>
);

function exportToProject(api: VectorCanvasApi | null) {
  if (!api) return;
  const svg = api.exportSVG();
  const cur = project.vector;
  if (!cur) return;
  setProject("vector", { ...cur, svg });
  setProject("svg", svg);
  setProject("dirty", true);
}

interface MenuBuilderArgs {
  api: VectorCanvasApi | null;
  refreshSelection: () => void;
  onBackHome: () => void;
  onCommit: () => void;
}

function buildMenuGroups(args: MenuBuilderArgs): MenuGroup[] {
  const { api, refreshSelection, onBackHome, onCommit } = args;
  const sel = (): paper.Item[] => api?.getSelection() ?? [];
  // `whenSel(min, fn)` returns the handler only when the selection
  // has ≥ `min` items, otherwise undefined — which the menubar
  // renders as disabled. Keeps the wiring declarative.
  const whenSel = (min: number, fn: () => void): (() => void) | undefined =>
    sel().length >= min ? fn : undefined;
  const whenApi = (fn: (a: VectorCanvasApi) => void): (() => void) | undefined =>
    api ? () => fn(api) : undefined;

  const fileGroup: MenuGroup = {
    label: "File",
    items: compact([
      { label: "Commit to project", shortcut: "", onSelect: () => onCommit() },
      { label: "Back to wizard", shortcut: "", onSelect: () => onBackHome() },
    ]),
  };

  const editGroup: MenuGroup = {
    label: "Edit",
    items: compact([
      { label: "Copy", shortcut: "Ctrl+C", onSelect: whenSel(1, () => copy(sel())) },
      {
        label: "Paste",
        shortcut: "Ctrl+V",
        onSelect: hasClipboard() && api ? () => { paste(api.scope, 16, 16); refreshSelection(); } : undefined,
      },
      {
        label: "Paste in place",
        shortcut: "Ctrl+Shift+V",
        onSelect: hasClipboard() && api ? () => { paste(api.scope, 0, 0); refreshSelection(); } : undefined,
      },
      {
        label: "Duplicate",
        shortcut: "Ctrl+D",
        onSelect: api && sel().length > 0 ? () => { duplicate(api.scope, sel()); refreshSelection(); } : undefined,
      },
    ]),
  };

  const objectGroup: MenuGroup = {
    label: "Object",
    items: compact([
      {
        label: "Group",
        shortcut: "Ctrl+G",
        onSelect: api && sel().length >= 2 ? () => { groupSelected(api.scope, sel()); refreshSelection(); } : undefined,
      },
      {
        label: "Ungroup",
        shortcut: "Ctrl+Shift+G",
        onSelect: whenSel(1, () => { ungroupSelected(sel()); refreshSelection(); }),
      },
      "separator",
      { label: "Lock", shortcut: "Ctrl+2", onSelect: whenSel(1, () => { lockSelected(sel()); refreshSelection(); }) },
      { label: "Unlock all", shortcut: "Ctrl+Alt+2", onSelect: whenApi((a) => { unlockAll(a.scope); refreshSelection(); }) },
      { label: "Hide", shortcut: "Ctrl+3", onSelect: whenSel(1, () => { hideSelected(sel()); refreshSelection(); }) },
      { label: "Show all", shortcut: "Ctrl+Alt+3", onSelect: whenApi((a) => { showAll(a.scope); refreshSelection(); }) },
      "separator",
      {
        label: "Bring to Front",
        shortcut: "Ctrl+Shift+]",
        onSelect: whenSel(1, () => { bringToFront(sel()); refreshSelection(); }),
      },
      {
        label: "Bring Forward",
        shortcut: "Ctrl+]",
        onSelect: whenSel(1, () => { bringForward(sel()); refreshSelection(); }),
      },
      {
        label: "Send Backward",
        shortcut: "Ctrl+[",
        onSelect: whenSel(1, () => { sendBackward(sel()); refreshSelection(); }),
      },
      {
        label: "Send to Back",
        shortcut: "Ctrl+Shift+[",
        onSelect: whenSel(1, () => { sendToBack(sel()); refreshSelection(); }),
      },
    ]),
  };

  const pathGroup: MenuGroup = {
    label: "Path",
    items: compact([
      {
        label: "Unite",
        onSelect: api && sel().length >= 2 ? () => { applyBoolean(api.scope, sel(), "unite"); refreshSelection(); } : undefined,
      },
      {
        label: "Subtract",
        onSelect: api && sel().length >= 2 ? () => { applyBoolean(api.scope, sel(), "subtract"); refreshSelection(); } : undefined,
      },
      {
        label: "Intersect",
        onSelect: api && sel().length >= 2 ? () => { applyBoolean(api.scope, sel(), "intersect"); refreshSelection(); } : undefined,
      },
      {
        label: "Exclude",
        onSelect: api && sel().length >= 2 ? () => { applyBoolean(api.scope, sel(), "exclude"); refreshSelection(); } : undefined,
      },
      "separator",
      {
        label: "Divide",
        onSelect: api && sel().length >= 2 ? () => { applyBoolean(api.scope, sel(), "divide"); refreshSelection(); } : undefined,
      },
      {
        label: "Trim",
        onSelect: api && sel().length >= 2 ? () => { applyBoolean(api.scope, sel(), "trim"); refreshSelection(); } : undefined,
      },
      "separator",
      ...alignMenuItems(api, refreshSelection),
    ]),
  };

  const viewGroup: MenuGroup = {
    label: "View",
    items: compact([
      {
        label: vectorViewStore.rulers ? "Hide Rulers" : "Show Rulers",
        shortcut: "Ctrl+R",
        onSelect: () => setVectorViewStore("rulers", (v) => !v),
      },
      {
        label: vectorViewStore.grid ? "Hide Grid" : "Show Grid",
        shortcut: "Ctrl+'",
        onSelect: () => setVectorViewStore("grid", (v) => !v),
      },
      {
        label: snapStore.toGrid ? "Disable Snap to Grid" : "Enable Snap to Grid",
        shortcut: "Ctrl+Shift+'",
        onSelect: () => setSnapStore("toGrid", (v) => !v),
      },
      "separator",
      {
        label: vectorViewStore.guidesVisible ? "Hide Guides" : "Show Guides",
        shortcut: "Ctrl+;",
        onSelect: whenApi((a) => {
          const next = !vectorViewStore.guidesVisible;
          setVectorViewStore("guidesVisible", next);
          setGuidesVisibility(a.scope, next);
          bumpViewTick();
        }),
      },
      {
        label: vectorViewStore.guidesLocked ? "Unlock Guides" : "Lock Guides",
        shortcut: "Ctrl+Alt+;",
        onSelect: whenApi((a) => {
          const next = !vectorViewStore.guidesLocked;
          setVectorViewStore("guidesLocked", next);
          setGuidesLocked(a.scope, next);
        }),
      },
      {
        label: "Clear Guides",
        shortcut: "Ctrl+Alt+G",
        onSelect: whenApi((a) => { clearGuides(a.scope); bumpViewTick(); }),
      },
      "separator",
      {
        label: vectorViewStore.outlineMode ? "Preview Mode" : "Outline Mode",
        shortcut: "Ctrl+Y",
        onSelect: whenApi((a) => {
          const next = !vectorViewStore.outlineMode;
          setVectorViewStore("outlineMode", next);
          applyOutlineMode(a.scope, next);
          bumpViewTick();
        }),
      },
      {
        label: vectorViewStore.smartGuides ? "Disable Smart Guides" : "Enable Smart Guides",
        onSelect: () => setVectorViewStore("smartGuides", (v) => !v),
      },
      "separator",
      { label: "Fit", shortcut: "Ctrl+0", onSelect: () => api?.fit() },
      { label: "Zoom in", shortcut: "+", onSelect: () => api?.zoomBy(1.4) },
      { label: "Zoom out", shortcut: "-", onSelect: () => api?.zoomBy(1 / 1.4) },
    ]),
  };

  return [fileGroup, editGroup, objectGroup, pathGroup, viewGroup];
}

function alignMenuItems(
  api: VectorCanvasApi | null,
  refreshSelection: () => void,
) {
  const items: Array<{ label: string; onSelect?: () => void } | "separator"> = [];
  const sel = (): paper.Item[] => api?.getSelection() ?? [];
  const alignTo: AlignTo = "selection";
  const make = (label: string, axis: AlignAxis) => ({
    label,
    onSelect:
      api && sel().length >= 2
        ? () => { applyAlign(api.scope, sel(), axis, alignTo); refreshSelection(); }
        : undefined,
  });
  items.push(make("Align Left", "left"));
  items.push(make("Align Center H", "centerH"));
  items.push(make("Align Right", "right"));
  items.push(make("Align Top", "top"));
  items.push(make("Align Center V", "centerV"));
  items.push(make("Align Bottom", "bottom"));
  items.push("separator");
  items.push({
    label: "Distribute Horizontally",
    onSelect:
      api && sel().length >= 3
        ? () => { applyDistribute(api.scope, sel(), "horizontal"); refreshSelection(); }
        : undefined,
  });
  items.push({
    label: "Distribute Vertically",
    onSelect:
      api && sel().length >= 3
        ? () => { applyDistribute(api.scope, sel(), "vertical"); refreshSelection(); }
        : undefined,
  });
  return items;
}

// Default export so the Router can `lazy(() => import(...))` this
// page — paper.js (~250 KB) only enters the bundle once the user
// actually navigates to the Vector Editor.
export default VectorEditorPage;
