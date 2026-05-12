import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  type Component,
} from "solid-js";
import { Slider } from "@kobalte/core/slider";
import { Switch as KSwitch } from "@kobalte/core/switch";
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Loader2,
  RotateCcw,
  Trash2,
  Wand2,
} from "lucide-solid";
import { ipc } from "~/lib/ipc";
import { project, setProject } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { useShortcut } from "~/lib/shortcuts";
import { parsePaths, viewBoxOf, distinctFills, type ParsedPath } from "~/lib/svgPaths";
import { pushOp, undo as historyUndo, redo as historyRedo, history } from "~/stores/historyStore";
import { t } from "~/i18n";

const ERASER_DEFAULT = 12;
const THRESHOLD_DEFAULT = 16;

export const RemoveBackgroundPage: Component = () => {
  const [selected, setSelected] = createSignal<Set<number>>(new Set<number>());
  const [eraser, setEraser] = createSignal(false);
  const [eraserSize, setEraserSize] = createSignal(ERASER_DEFAULT);
  const [threshold, setThreshold] = createSignal(THRESHOLD_DEFAULT);
  const [busy, setBusy] = createSignal(false);
  const [preview, setPreview] = createSignal<{ ids: number[]; svg: string } | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [areaMap, setAreaMap] = createSignal<Map<number, number>>(new Map<number, number>());

  // Reset selection + refresh area map if the underlying SVG changes.
  createEffect(
    on(
      () => project.vector?.svg ?? null,
      (svg) => {
        setSelected(new Set<number>());
        setPreview(null);
        if (!svg) {
          setAreaMap(new Map<number, number>());
          return;
        }
        void ipc.listVectorPaths(svg).then((infos) => {
          if (project.vector?.svg !== svg) return;
          const m = new Map<number, number>();
          for (const info of infos) m.set(info.id, info.area);
          setAreaMap(m);
        });
      },
    ),
  );

  const paths = createMemo<ParsedPath[]>(() =>
    project.vector ? parsePaths(project.vector.svg) : [],
  );
  const vb = createMemo(() => (project.vector ? viewBoxOf(project.vector.svg) : null));
  const fills = createMemo(() =>
    project.vector ? distinctFills(project.vector.svg) : [],
  );

  const toggle = (id: number) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectAllOfColor = async (hex: string) => {
    const svg = project.vector?.svg;
    if (!svg) return;
    try {
      const ids = await ipc.pathsByColor(svg, hex);
      setSelected((s) => {
        const next = new Set(s);
        for (const id of ids) next.add(id);
        return next;
      });
    } catch (e: unknown) {
      setError((e as { message?: string })?.message ?? String(e));
    }
  };

  const onCanvasClick = async (e: MouseEvent, container: HTMLDivElement) => {
    const svg = project.vector?.svg;
    if (!svg) return;
    const vbox = vb();
    if (!vbox) return;
    const pt = screenToImage(e.clientX, e.clientY, container, vbox.width, vbox.height);
    if (!pt) return;
    try {
      const id = await ipc.hitTestPath(svg, pt.x, pt.y);
      if (id !== null) toggle(id);
    } catch (e: unknown) {
      setError((e as { message?: string })?.message ?? String(e));
    }
  };

  const eraserHit = async (e: PointerEvent, container: HTMLDivElement) => {
    const svg = project.vector?.svg;
    if (!svg) return;
    const vbox = vb();
    if (!vbox) return;
    const pt = screenToImage(e.clientX, e.clientY, container, vbox.width, vbox.height);
    if (!pt) return;
    try {
      const id = await ipc.hitTestPath(svg, pt.x, pt.y);
      if (id === null) return;
      const area = areaMap().get(id) ?? Infinity;
      if (area > threshold() * threshold()) return;
      setSelected((s) => {
        if (s.has(id)) return s;
        const next = new Set(s);
        next.add(id);
        return next;
      });
    } catch {
      /* swallow */
    }
  };

  const startAutoCleanup = async () => {
    const svg = project.vector?.svg;
    if (!svg) return;
    setBusy(true);
    setError(null);
    try {
      const ids = await ipc.smallPaths(svg, threshold() * threshold());
      const after = await ipc.removePaths(svg, ids);
      setPreview({ ids, svg: after });
    } catch (e: unknown) {
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const applyPreview = () => {
    const p = preview();
    if (!p) return;
    commitNewSvg(p.svg);
    setPreview(null);
  };

  const applySelection = async () => {
    const svg = project.vector?.svg;
    if (!svg || selected().size === 0) return;
    setBusy(true);
    setError(null);
    try {
      const ids = Array.from(selected());
      const next = await ipc.removePaths(svg, ids);
      commitNewSvg(next);
      setSelected(new Set<number>());
    } catch (e: unknown) {
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const commitNewSvg = (next: string) => {
    const cur = project.vector;
    if (!cur) return;
    pushOp({
      id: makeOpId(),
      area: "vector",
      label: "Remove background paths",
      payload: { prevSvg: cur.svg },
    });
    setProject("vector", { ...cur, svg: next });
    setProject("svg", next);
    setProject("dirty", true);
  };

  useShortcut("ctrl+z", () => {
    const op = historyUndo("vector");
    if (!op) return;
    const payload = op.payload as { prevSvg: string } | null;
    if (!payload) return;
    const cur = project.vector;
    if (!cur) return;
    pushVectorRedoPayload(cur.svg);
    setProject("vector", { ...cur, svg: payload.prevSvg });
    setProject("svg", payload.prevSvg);
  });
  useShortcut("ctrl+y", () => {
    const op = historyRedo("vector");
    if (!op) return;
    const payload = op.payload as { prevSvg?: string; nextSvg?: string } | null;
    const next = payload?.nextSvg ?? payload?.prevSvg ?? null;
    if (!next) return;
    const cur = project.vector;
    if (!cur) return;
    setProject("vector", { ...cur, svg: next });
    setProject("svg", next);
  });

  let containerRef: HTMLDivElement | undefined;
  let dragging = false;
  onCleanup(() => (dragging = false));

  const onPointerDown = (e: PointerEvent) => {
    if (!eraser() || e.button !== 0 || !containerRef) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragging = true;
    void eraserHit(e, containerRef);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!eraser() || !dragging || !containerRef) return;
    void eraserHit(e, containerRef);
  };
  const onPointerUp = (e: PointerEvent) => {
    (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    dragging = false;
  };

  const totalSelectedArea = createMemo(() => {
    const sel = selected();
    if (sel.size === 0) return 0;
    let a = 0;
    const m = areaMap();
    for (const id of sel) a += m.get(id) ?? 0;
    return a;
  });

  return (
    <div class="flex h-full min-h-0 flex-col">
      <Header />
      <div class="grid min-h-0 flex-1 grid-cols-[1fr_340px] gap-3 p-4">
        <div
          ref={containerRef}
          class="relative min-h-0 overflow-hidden rounded-md border"
          style={{
            "background-color": "var(--vm-surface-2)",
            "border-color": "var(--vm-border)",
            cursor: eraser() ? "none" : "crosshair",
            "background-image":
              "linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border)), linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border))",
            "background-size": "24px 24px",
            "background-position": "0 0, 12px 12px",
            "touch-action": "none",
          }}
          onClick={(e) => {
            if (eraser()) return;
            if (containerRef) void onCanvasClick(e, containerRef);
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          <Show
            when={project.vector && vb()}
            fallback={
              <div
                class="grid h-full place-items-center text-sm"
                style={{ color: "var(--vm-text-faint)" }}
              >
                Run Path Smoothing first.
              </div>
            }
          >
            <BaseSvg svg={preview() ? preview()!.svg : project.vector!.svg} />
            <SelectionOverlay
              paths={paths()}
              selected={selected()}
              vb={vb()!}
            />
          </Show>
        </div>
        <Controls
          selectedCount={selected().size}
          selectedArea={totalSelectedArea()}
          fills={fills()}
          onColorSelect={selectAllOfColor}
          eraser={eraser()}
          onEraserToggle={setEraser}
          eraserSize={eraserSize()}
          onEraserSize={setEraserSize}
          threshold={threshold()}
          onThreshold={setThreshold}
          onAutoCleanup={startAutoCleanup}
          preview={preview()}
          onApplyPreview={applyPreview}
          onCancelPreview={() => setPreview(null)}
          onApplySelection={applySelection}
          onClearSelection={() => setSelected(new Set<number>())}
          busy={busy()}
          error={error()}
          canUndo={history.vector.past.length > 0}
        />
      </div>
      <Footer />
    </div>
  );
};

function pushVectorRedoPayload(nextSvg: string) {
  // After an undo we want redo to restore `nextSvg`. The historyStore
  // moves the op from `past → future` for us; we just need its payload
  // to carry the *new* SVG so redo knows what to apply. The cleanest
  // tweak is to mutate the op's payload in place once it lands on the
  // future stack. We approximate that by inspecting the latest future
  // entry the store now holds.
  const fut = history.vector.future[0];
  if (!fut) return;
  const payload = fut.payload as { prevSvg?: string; nextSvg?: string };
  payload.nextSvg = nextSvg;
}

const Header: Component = () => (
  <header class="flex items-center gap-3 border-b px-4 py-2" style={{ "border-color": "var(--vm-border)" }}>
    <h1 class="text-sm font-semibold">{t("removeBackground.title")}</h1>
    <Show when={project.vector}>
      {(v) => (
        <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
          {v().pathCount} paths · {v().anchorCount} anchors
        </span>
      )}
    </Show>
  </header>
);

const BaseSvg: Component<{ svg: string }> = (props) => (
  <div
    class="pointer-events-none absolute inset-0"
    innerHTML={fitSvg(props.svg)}
    style={{ display: "grid", "place-items": "center" }}
  />
);

const SelectionOverlay: Component<{
  paths: ParsedPath[];
  selected: Set<number>;
  vb: { width: number; height: number };
}> = (props) => {
  const selectedPaths = () => props.paths.filter((p) => props.selected.has(p.id));
  return (
    <Show when={selectedPaths().length > 0}>
      <svg
        class="pointer-events-none absolute inset-0"
        viewBox={`0 0 ${props.vb.width} ${props.vb.height}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ width: "100%", height: "100%" }}
      >
        <For each={selectedPaths()}>
          {(p) => (
            <path
              d={p.d}
              fill="rgba(220, 38, 38, 0.25)"
              stroke="#dc2626"
              stroke-width={Math.max(1, Math.round(props.vb.width / 400))}
              stroke-dasharray={`${4 * Math.max(1, Math.round(props.vb.width / 400))} ${2 * Math.max(1, Math.round(props.vb.width / 400))}`}
              vector-effect="non-scaling-stroke"
            />
          )}
        </For>
      </svg>
    </Show>
  );
};

const Controls: Component<{
  selectedCount: number;
  selectedArea: number;
  fills: string[];
  onColorSelect: (hex: string) => void;
  eraser: boolean;
  onEraserToggle: (v: boolean) => void;
  eraserSize: number;
  onEraserSize: (n: number) => void;
  threshold: number;
  onThreshold: (n: number) => void;
  onAutoCleanup: () => void;
  preview: { ids: number[]; svg: string } | null;
  onApplyPreview: () => void;
  onCancelPreview: () => void;
  onApplySelection: () => void;
  onClearSelection: () => void;
  busy: boolean;
  error: string | null;
  canUndo: boolean;
}> = (props) => {
  return (
    <aside
      class="flex min-h-0 flex-col gap-4 overflow-y-auto rounded-lg border p-4"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <Section title="Selection">
        <div class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
          <Show
            when={props.selectedCount > 0}
            fallback={<span>No shapes selected — click one or use the colour list below.</span>}
          >
            <span class="font-medium" style={{ color: "var(--vm-text)" }}>
              {props.selectedCount}
            </span>
            {" shapes · "}
            <span class="tabular-nums">{props.selectedArea.toFixed(0)} px²</span>
          </Show>
        </div>
        <button
          type="button"
          onClick={props.onClearSelection}
          disabled={props.selectedCount === 0}
          class="flex h-7 cursor-pointer items-center justify-center gap-1 rounded border text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            color: "var(--vm-text-muted)",
          }}
        >
          <RotateCcw size={11} />
          Clear selection
        </button>
      </Section>

      <Section title="Remove all of color">
        <Show when={props.fills.length > 0} fallback={<Hint>No paths to inspect yet.</Hint>}>
          <div class="grid grid-cols-6 gap-1">
            <For each={props.fills}>
              {(hex) => (
                <button
                  type="button"
                  onClick={() => props.onColorSelect(hex)}
                  class="aspect-square cursor-pointer rounded border"
                  style={{
                    "background-color": hex,
                    "border-color": "var(--vm-border-strong)",
                  }}
                  title={`Select all ${hex}`}
                />
              )}
            </For>
          </div>
        </Show>
      </Section>

      <Section title="Eraser Brush">
        <ToggleRow
          label={`Eraser ${props.eraser ? "on" : "off"}`}
          checked={props.eraser}
          onChange={props.onEraserToggle}
        />
        <Show when={props.eraser}>
          <Row label={`Brush size (${props.eraserSize}px²-cutoff via threshold)`}>
            <RangeSlider
              min={1}
              max={64}
              value={props.eraserSize}
              onChange={props.onEraserSize}
            />
          </Row>
          <Hint>Drag over small shapes (area &lt; threshold²) to mark them.</Hint>
        </Show>
      </Section>

      <Section title="Auto-cleanup">
        <Row label={`Max shape size (${props.threshold}px = ${props.threshold * props.threshold}px²)`}>
          <RangeSlider min={0} max={100} value={props.threshold} onChange={props.onThreshold} />
        </Row>
        <button
          type="button"
          onClick={props.onAutoCleanup}
          disabled={props.busy || !project.vector}
          class="flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md border text-xs disabled:cursor-not-allowed disabled:opacity-50"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            color: "var(--vm-text)",
          }}
        >
          <Wand2 size={12} />
          Preview auto-cleanup
        </button>
        <Show when={props.preview}>
          {(p) => (
            <div
              class="flex flex-col gap-2 rounded border p-2"
              style={{
                "background-color": "color-mix(in srgb, var(--vm-warning) 8%, var(--vm-surface))",
                "border-color": "var(--vm-warning)",
              }}
            >
              <span class="text-[11px]" style={{ color: "var(--vm-text)" }}>
                Preview: <span class="font-medium tabular-nums">{p().ids.length}</span> shapes will be removed
              </span>
              <div class="flex gap-1.5">
                <button
                  type="button"
                  onClick={props.onApplyPreview}
                  class="flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded text-[11px] font-medium"
                  style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={props.onCancelPreview}
                  class="flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded border text-[11px]"
                  style={{
                    "background-color": "var(--vm-surface)",
                    "border-color": "var(--vm-border)",
                    color: "var(--vm-text-muted)",
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </Show>
      </Section>

      <button
        type="button"
        onClick={props.onApplySelection}
        disabled={props.busy || props.selectedCount === 0}
        class="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        style={{ "background-color": "var(--vm-danger)", color: "white" }}
      >
        <Show when={props.busy} fallback={<Trash2 size={14} />}>
          <Loader2 size={14} class="animate-spin" />
        </Show>
        Apply removals
      </button>

      <Show when={props.canUndo}>
        <div class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
          Ctrl+Z reverts the last removal.
        </div>
      </Show>

      <Show when={props.error}>
        <div
          class="rounded border px-3 py-2 text-xs"
          style={{
            "background-color": "color-mix(in srgb, var(--vm-danger) 10%, transparent)",
            "border-color": "var(--vm-danger)",
            color: "var(--vm-danger)",
          }}
        >
          {props.error}
        </div>
      </Show>
    </aside>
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
      Back
    </button>
    <button
      type="button"
      onClick={() => setUiStore("currentPage", "export-result")}
      disabled={!project.vector}
      class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
      style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
    >
      Continue to Export
      <ChevronRight size={14} />
    </button>
  </footer>
);

const Section: Component<{ title: string; children: any }> = (props) => (
  <section class="flex flex-col gap-2">
    <h3 class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text-muted)" }}>
      {props.title}
    </h3>
    {props.children}
  </section>
);

const Row: Component<{ label: string; children: any }> = (props) => (
  <div class="flex flex-col gap-1">
    <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
      {props.label}
    </span>
    {props.children}
  </div>
);

const Hint: Component<{ children: any }> = (props) => (
  <p class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
    {props.children}
  </p>
);

const ToggleRow: Component<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = (
  props,
) => (
  <KSwitch
    checked={props.checked}
    onChange={props.onChange}
    class="flex cursor-pointer items-center justify-between"
  >
    <KSwitch.Label class="flex items-center gap-1.5 text-xs">
      <Eraser size={11} />
      {props.label}
    </KSwitch.Label>
    <KSwitch.Input class="sr-only" />
    <KSwitch.Control
      class="relative inline-block h-4 w-7 rounded-full transition-colors"
      style={{ "background-color": props.checked ? "var(--vm-accent)" : "var(--vm-border-strong)" }}
    >
      <KSwitch.Thumb
        class="block h-3 w-3 rounded-full"
        style={{
          "background-color": "white",
          transform: props.checked ? "translate(14px, 2px)" : "translate(2px, 2px)",
        }}
      />
    </KSwitch.Control>
  </KSwitch>
);

const RangeSlider: Component<{ min: number; max: number; value: number; onChange: (n: number) => void }> = (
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

function screenToImage(
  clientX: number,
  clientY: number,
  container: HTMLElement,
  imgW: number,
  imgH: number,
): { x: number; y: number } | null {
  if (!imgW || !imgH) return null;
  const rect = container.getBoundingClientRect();
  const containerAspect = rect.width / rect.height;
  const imgAspect = imgW / imgH;
  let dispW: number;
  let dispH: number;
  let offX: number;
  let offY: number;
  if (containerAspect > imgAspect) {
    dispH = rect.height;
    dispW = dispH * imgAspect;
    offX = (rect.width - dispW) / 2;
    offY = 0;
  } else {
    dispW = rect.width;
    dispH = dispW / imgAspect;
    offX = 0;
    offY = (rect.height - dispH) / 2;
  }
  const localX = clientX - rect.left - offX;
  const localY = clientY - rect.top - offY;
  if (localX < 0 || localY < 0 || localX >= dispW || localY >= dispH) return null;
  return {
    x: (localX / dispW) * imgW,
    y: (localY / dispH) * imgH,
  };
}

function fitSvg(svg: string): string {
  const noW = svg.replace(/\swidth="[^"]*"/, "");
  const noH = noW.replace(/\sheight="[^"]*"/, "");
  return noH.replace(
    /<svg/,
    '<svg style="max-width:100%;max-height:100%;width:100%;height:100%"',
  );
}

function makeOpId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
