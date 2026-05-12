import { For, Match, Show, Switch, type Component } from "solid-js";
import { Slider } from "@kobalte/core/slider";
import { Switch as KSwitch } from "@kobalte/core/switch";
import { Maximize2, Minimize2, Eraser, Palette } from "lucide-solid";
import { toolStore, setToolStore, clearSelection } from "~/stores/toolStore";
import { project, setProject } from "~/stores/projectStore";
import type { PaletteEntry } from "~/lib/ipc";
import {
  expandSelection,
  recolourSelection,
  translateSelection,
} from "~/lib/tools/magicWandTool";
import { ColorPickerPopover, AddColorTrigger } from "~/components/Palette/ColorPickerPopover";
import { makeSolid } from "~/lib/paletteHelpers";

const STAR_POINT_RANGE = { min: 3, max: 12 };
const POLY_SIDE_RANGE = { min: 3, max: 12 };
const LINE_THICKNESS_RANGE = { min: 1, max: 16 };

export const PropertiesPanel: Component = () => {
  const tool = () => {
    const id = toolStore.activeToolId;
    return id ? toolStore.registry[id] : null;
  };

  return (
    <aside
      class="flex flex-col gap-3 rounded-lg border p-3"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <header
        class="text-[11px] font-semibold uppercase tracking-wider"
        style={{ color: "var(--vm-text-muted)" }}
      >
        Properties
      </header>

      <div class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
        Active tool:{" "}
        <span class="font-medium" style={{ color: "var(--vm-text)" }}>
          {tool()?.label ?? "—"}
        </span>
      </div>

      <ActiveColor palette={project.palette} selected={project.paletteUi.selectedIndex} />

      <Switch>
        <Match when={tool()?.id === "pencil"}>
          <BrushSize />
          <AntiAliasToggle />
        </Match>
        <Match when={tool()?.id === "fill"}>
          <Tolerance hint="0 = exact palette match · 50 = any Lab neighbour" />
          <AntiAliasToggle />
        </Match>
        <Match when={tool()?.id === "line"}>
          <Row label={`Thickness (${toolStore.lineThickness} px)`}>
            <ToolSlider
              min={LINE_THICKNESS_RANGE.min}
              max={LINE_THICKNESS_RANGE.max}
              value={toolStore.lineThickness}
              onChange={(n) => setToolStore("lineThickness", n)}
            />
            <Hint>Shift = 15° angle snap</Hint>
          </Row>
        </Match>
        <Match when={tool()?.id === "rect"}>
          <FilledToggle
            label="Filled"
            value={toolStore.rectFilled}
            onChange={(v) => setToolStore("rectFilled", v)}
          />
          <Hint>Shift = square</Hint>
        </Match>
        <Match when={tool()?.id === "ellipse"}>
          <FilledToggle
            label="Filled"
            value={toolStore.ellipseFilled}
            onChange={(v) => setToolStore("ellipseFilled", v)}
          />
          <Hint>Shift = circle</Hint>
        </Match>
        <Match when={tool()?.id === "ring"}>
          <Hint>Shift = fixed inner/outer ratio</Hint>
        </Match>
        <Match when={tool()?.id === "star"}>
          <Row label={`Points (${toolStore.starPoints})`}>
            <ToolSlider
              min={STAR_POINT_RANGE.min}
              max={STAR_POINT_RANGE.max}
              value={toolStore.starPoints}
              onChange={(n) => setToolStore("starPoints", n)}
            />
          </Row>
          <Row label={`Inner Ratio (${toolStore.starInnerRatio.toFixed(2)})`}>
            <Slider
              minValue={0.1}
              maxValue={0.9}
              step={0.05}
              value={[toolStore.starInnerRatio]}
              onChange={(v) => setToolStore("starInnerRatio", v[0] ?? 0.5)}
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
          </Row>
        </Match>
        <Match when={tool()?.id === "polygon"}>
          <Row label={`Sides (${toolStore.polygonSides})`}>
            <ToolSlider
              min={POLY_SIDE_RANGE.min}
              max={POLY_SIDE_RANGE.max}
              value={toolStore.polygonSides}
              onChange={(n) => setToolStore("polygonSides", n)}
            />
          </Row>
        </Match>
        <Match when={tool()?.id === "wand"}>
          <Tolerance hint="0 = single pixel · 50 = any Lab neighbour" />
          <SelectionOps />
        </Match>
        <Match when={tool()?.id === "zap"}>
          <Hint>Click a region to split it at the cursor's x — left half recolours to Active.</Hint>
        </Match>
      </Switch>
    </aside>
  );
};

const Row: Component<{ label: string; children: any }> = (props) => (
  <section class="flex flex-col gap-1">
    <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
      {props.label}
    </span>
    {props.children}
  </section>
);

const Hint: Component<{ children: any }> = (props) => (
  <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
    {props.children}
  </p>
);

const BrushSize: Component = () => (
  <Row label={`Brush Size (${toolStore.brushSize} px)`}>
    <ToolSlider min={1} max={32} value={toolStore.brushSize} onChange={(n) => setToolStore("brushSize", n)} />
    <Hint>
      Shortcuts: <kbd>[</kbd> shrink, <kbd>]</kbd> grow
    </Hint>
  </Row>
);

const Tolerance: Component<{ hint: string }> = (props) => (
  <Row label={`Tolerance (${toolStore.tolerance})`}>
    <ToolSlider min={0} max={50} value={toolStore.tolerance} onChange={(n) => setToolStore("tolerance", n)} />
    <Hint>{props.hint}</Hint>
  </Row>
);

const AntiAliasToggle: Component = () => (
  <ToggleRow
    label="Anti-Aliasing"
    checked={toolStore.useAntiAlias}
    onChange={(v) => setToolStore("useAntiAlias", v)}
  />
);

const FilledToggle: Component<{ label: string; value: boolean; onChange: (v: boolean) => void }> = (
  props,
) => (
  <ToggleRow label={props.label} checked={props.value} onChange={props.onChange} />
);

const SelectionOps: Component = () => {
  const sel = () => toolStore.selection;
  return (
    <div class="flex flex-col gap-1.5">
      <div class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        Selection
      </div>
      <Show
        when={sel().pixels && sel().pixels!.length > 0}
        fallback={
          <Hint>Click a region to select.</Hint>
        }
      >
        <div class="text-[11px]" style={{ color: "var(--vm-text)" }}>
          <span class="tabular-nums">{sel().pixels!.length}</span> px selected
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <ActionButton
            label="Recolor"
            Icon={Palette}
            onClick={() => recolourSelection(project.paletteUi.selectedIndex ?? 0)}
          />
          <ActionButton
            label="Delete"
            Icon={Eraser}
            danger
            onClick={() => {
              recolourSelection(0);
              clearSelection();
            }}
          />
          <ActionButton label="Expand" Icon={Maximize2} onClick={() => expandSelection(1)} />
          <ActionButton label="Contract" Icon={Minimize2} onClick={() => expandSelection(-1)} />
        </div>
        <Hint>Arrow keys move the mask · Delete clears</Hint>
        <button
          type="button"
          onClick={() => {
            translateSelection(0, 0);
            clearSelection();
          }}
          class="h-7 cursor-pointer rounded border text-[11px]"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            color: "var(--vm-text-muted)",
          }}
        >
          Deselect
        </button>
      </Show>
    </div>
  );
};

const ActionButton: Component<{
  label: string;
  Icon: Component<{ size?: number }>;
  onClick: () => void;
  danger?: boolean;
}> = (props) => (
  <button
    type="button"
    onClick={props.onClick}
    class="flex h-7 cursor-pointer items-center justify-center gap-1 rounded border text-[11px] transition-colors"
    style={{
      "background-color": "var(--vm-surface)",
      "border-color": "var(--vm-border)",
      color: props.danger ? "var(--vm-danger)" : "var(--vm-text)",
    }}
    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface)")}
  >
    <props.Icon size={11} />
    {props.label}
  </button>
);

const CHECKER_BG =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><rect width='4' height='4' fill='%23ffffff'/><rect x='4' y='4' width='4' height='4' fill='%23ffffff'/><rect x='4' width='4' height='4' fill='%23c4c4c4'/><rect y='4' width='4' height='4' fill='%23c4c4c4'/></svg>\")";

function swatchStyle(entry: PaletteEntry): Record<string, string> {
  if (entry.kind === "transparent") {
    return { "background-image": CHECKER_BG, "background-size": "8px 8px" };
  }
  return { "background-color": `rgb(${entry.rgb[0]}, ${entry.rgb[1]}, ${entry.rgb[2]})` };
}

function hexFor(entry: PaletteEntry): string {
  if (entry.kind === "transparent") return "Transparent";
  const h = (n: number) => n.toString(16).padStart(2, "0");
  const [r, g, b] = entry.rgb;
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function addColorAndSelect(rgb: [number, number, number], name: string | null) {
  const entry = makeSolid(rgb, name);
  const tIdx = project.palette.findIndex((p) => p.kind === "transparent");
  setProject("palette", (cur) => {
    const next = [...cur];
    if (tIdx >= 0) next.splice(tIdx, 0, entry);
    else next.push(entry);
    return next;
  });
  const newIndex = tIdx >= 0 ? tIdx : project.palette.length - 1;
  setProject("paletteUi", "selectedIndex", newIndex);
  setProject("dirty", true);
}

const ActiveColor: Component<{ palette: PaletteEntry[]; selected: number | null }> = (props) => {
  const current = () => {
    const i = props.selected ?? 0;
    return props.palette[i] ?? props.palette[0] ?? null;
  };

  return (
    <section class="flex flex-col gap-1.5">
      <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        Active Color
      </span>
      <Show
        when={current()}
        fallback={
          <span class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
            No palette — generate one first.
          </span>
        }
      >
        {(c) => (
          <div class="flex items-center gap-2">
            <div
              class="h-7 w-7 rounded border"
              style={{
                ...swatchStyle(c()),
                "border-color": "var(--vm-border-strong)",
              }}
            />
            <span class="font-mono text-[11px]" style={{ color: "var(--vm-text)" }}>
              {hexFor(c())}
            </span>
            <span class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
              #{props.selected ?? 0}
            </span>
          </div>
        )}
      </Show>
      <Show when={props.palette.length > 1}>
        <div class="grid grid-cols-8 gap-1">
          <For each={props.palette}>
            {(entry, i) => (
              <button
                type="button"
                onClick={() => {
                  setProject("paletteUi", "selectedIndex", i());
                  const sel = toolStore.selection;
                  if (
                    toolStore.activeToolId === "wand" &&
                    sel.pixels &&
                    sel.pixels.length > 0
                  ) {
                    // recolourSelection uses activePaintLabel via the
                    // selection-store path; pass the index directly to
                    // honour transparent slots without an extra read.
                    recolourSelection(
                      entry.kind === "transparent" ? 255 : i(),
                    );
                  }
                }}
                class="aspect-square cursor-pointer rounded border"
                style={{
                  ...swatchStyle(entry),
                  "border-color":
                    (props.selected ?? 0) === i() ? "var(--vm-accent)" : "var(--vm-border-strong)",
                  "border-width": (props.selected ?? 0) === i() ? "2px" : "1px",
                }}
                title={hexFor(entry)}
              />
            )}
          </For>
        </div>
      </Show>
      <ColorPickerPopover
        showNameInput
        onAdd={addColorAndSelect}
        trigger={(open) => <AddColorTrigger onClick={open} />}
      />
    </section>
  );
};

const ToolSlider: Component<{ min: number; max: number; value: number; onChange: (v: number) => void }> = (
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

const ToggleRow: Component<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = (
  props,
) => (
  <KSwitch
    checked={props.checked}
    onChange={props.onChange}
    class="flex cursor-pointer items-center justify-between"
  >
    <KSwitch.Label class="text-xs">{props.label}</KSwitch.Label>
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
