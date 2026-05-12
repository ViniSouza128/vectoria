import { For, Match, Show, Switch, createMemo, createSignal, type Component } from "solid-js";
import { NumberField } from "@kobalte/core/number-field";
import { ToggleGroup } from "@kobalte/core/toggle-group";
import { Select } from "@kobalte/core/select";
import { Slider } from "@kobalte/core/slider";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Combine,
  Divide,
  Lock,
  Minus,
  Plus,
  Scissors,
  SquareDashed,
  Unlock,
} from "lucide-solid";
import type { VectorCanvasApi } from "~/components/Canvas/VectorCanvas";
import { setVectorToolStore, vectorToolStore } from "~/stores/vectorToolStore";
import {
  applyAlign,
  applyBoolean,
  applyDistribute,
  bringForward,
  bringToFront,
  sendBackward,
  sendToBack,
  type AlignAxis,
  type AlignTo,
  type BooleanOp,
} from "~/lib/vectorOps";

/**
 * Vector Properties panel (E15). Reads `paper.project.activeLayer
 * .selectedItems` via the canvas api and applies mutations live.
 *
 * Multi-select: the panel shows the first item's values; mutations
 * apply to every selected item. Mixed values fall back to whatever
 * the first item shows.
 *
 * Notes on Kobalte coverage (DECISIONS 052):
 *   - NumberField, ToggleGroup, Select, Slider come from Kobalte
 *     0.13 — used directly.
 *   - Color inputs use native `<input type="color">` because
 *     Kobalte's ColorPicker only landed in 0.14 (see DECISIONS 035).
 *   - Per-corner radius is parked for a polish pass — only the
 *     uniform Live Corners slider ships in E15.
 */
export interface VectorPropertiesPanelProps {
  api: VectorCanvasApi | null;
  /** Page-level helper that re-reads paper's selection bounds into
   *  `vectorToolStore` after every mutation. */
  onChange: () => void;
}

type FillMode = "solid" | "linear" | "radial" | "none";
const FILL_MODES: FillMode[] = ["solid", "linear", "radial", "none"];

interface GradientStop {
  color: string;
  offset: number;
}

export const VectorPropertiesPanel: Component<VectorPropertiesPanelProps> = (props) => {
  // Tick re-runs the memo whenever the page reports a selection change.
  const items = createMemo<paper.Item[]>(() => {
    void vectorToolStore.selectionCount;
    void vectorToolStore.selectionBounds;
    return props.api?.getSelection() ?? [];
  });
  const first = () => items()[0] ?? null;
  const scope = () => props.api?.scope ?? null;

  const apply = (fn: (item: paper.Item) => void) => {
    for (const it of items()) fn(it);
    props.onChange();
  };

  return (
    <aside
      class="flex h-full w-full min-h-0 flex-col gap-3 overflow-y-auto rounded-md border p-3"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <header class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text-muted)" }}>
        Properties
      </header>

      <Show
        when={first()}
        fallback={
          <span class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
            Select one or more items to edit.
          </span>
        }
      >
        {(item) => (
          <>
            <SelectionSummary count={items().length} />
            <FillSection item={item()} scope={scope()} apply={apply} />
            <StrokeSection item={item()} scope={scope()} apply={apply} />
            <TransformSection item={item()} scope={scope()} apply={apply} />
            <Show when={isRectangle(item())}>
              <LiveCornersSection item={item()} scope={scope()} apply={apply} />
            </Show>
            <PathfinderSection
              items={items()}
              scope={scope()}
              onChange={props.onChange}
              api={props.api}
            />
            <AlignSection
              items={items()}
              scope={scope()}
              onChange={props.onChange}
            />
            <DistributeSection
              items={items()}
              scope={scope()}
              onChange={props.onChange}
            />
            <ArrangeSection items={items()} onChange={props.onChange} />
          </>
        )}
      </Show>
    </aside>
  );
};

const SelectionSummary: Component<{ count: number }> = (props) => (
  <div class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
    {props.count} item{props.count === 1 ? "" : "s"} selected
  </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// Fill section
// ─────────────────────────────────────────────────────────────────────────────

const FillSection: Component<{
  item: paper.Item;
  scope: paper.PaperScope | null;
  apply: (fn: (item: paper.Item) => void) => void;
}> = (props) => {
  const initialMode = () => detectFillMode(props.item);
  const [mode, setMode] = createSignal<FillMode>(initialMode());
  const [solid, setSolid] = createSignal<string>(detectSolidHex(props.item) ?? "#888888");
  const [stops, setStops] = createSignal<GradientStop[]>(detectStops(props.item) ?? [
    { color: "#FFFFFF", offset: 0 },
    { color: "#000000", offset: 1 },
  ]);
  const [angle, setAngle] = createSignal<number>(0);

  const applyFill = (m: FillMode) => {
    setMode(m);
    if (!props.scope) return;
    props.apply((item) => {
      if (m === "none") {
        item.fillColor = null;
        return;
      }
      if (m === "solid") {
        item.fillColor = new props.scope!.Color(solid());
        return;
      }
      item.fillColor = buildGradient(props.scope!, item, stops(), m === "radial", angle());
    });
  };

  return (
    <Section title="Fill">
      <FillModeSelect value={mode()} onChange={applyFill} />
      <Switch>
        <Match when={mode() === "solid"}>
          <ColorRow
            value={solid()}
            onChange={(hex) => {
              setSolid(hex);
              if (!props.scope) return;
              props.apply((item) => {
                item.fillColor = new props.scope!.Color(hex);
              });
            }}
          />
        </Match>
        <Match when={mode() === "linear" || mode() === "radial"}>
          <For each={stops()}>
            {(s, i) => (
              <div class="flex items-center gap-2">
                <ColorRow
                  value={s.color}
                  onChange={(hex) => {
                    const next = [...stops()];
                    next[i()] = { ...next[i()]!, color: hex };
                    setStops(next);
                    applyFill(mode());
                  }}
                />
                <NumberStub
                  label={`stop ${i()}`}
                  value={s.offset}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => {
                    const next = [...stops()];
                    next[i()] = { ...next[i()]!, offset: v };
                    setStops(next);
                    applyFill(mode());
                  }}
                />
              </div>
            )}
          </For>
          <Show when={mode() === "linear"}>
            <Row label={`Angle (${Math.round(angle())}°)`}>
              <SliderStub
                min={0}
                max={360}
                value={angle()}
                onChange={(v) => {
                  setAngle(v);
                  applyFill("linear");
                }}
              />
            </Row>
          </Show>
        </Match>
      </Switch>
    </Section>
  );
};

const FillModeSelect: Component<{ value: FillMode; onChange: (m: FillMode) => void }> = (props) => (
  <Select<FillMode>
    value={props.value}
    onChange={(v) => v && props.onChange(v)}
    options={FILL_MODES}
    itemComponent={(p) => (
      <Select.Item
        item={p.item}
        class="cursor-pointer rounded px-2 py-1 text-xs capitalize hover:bg-[var(--vm-surface-hover)]"
      >
        <Select.ItemLabel>{p.item.rawValue}</Select.ItemLabel>
      </Select.Item>
    )}
  >
    <Select.Trigger
      class="flex h-7 w-full items-center justify-between rounded border px-2 text-xs capitalize"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
        color: "var(--vm-text)",
      }}
    >
      <Select.Value<FillMode>>{(s) => s.selectedOption()}</Select.Value>
      <Select.Icon><ChevronDown size={12} /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Content
        class="z-50 rounded border p-1 shadow-md"
        style={{
          "background-color": "var(--vm-surface)",
          "border-color": "var(--vm-border)",
          "box-shadow": "var(--vm-shadow)",
        }}
      >
        <Select.Listbox class="flex flex-col" />
      </Select.Content>
    </Select.Portal>
  </Select>
);

// ─────────────────────────────────────────────────────────────────────────────
// Stroke section
// ─────────────────────────────────────────────────────────────────────────────

const StrokeSection: Component<{
  item: paper.Item;
  scope: paper.PaperScope | null;
  apply: (fn: (item: paper.Item) => void) => void;
}> = (props) => {
  const [hex, setHex] = createSignal<string>(detectSolidHex(props.item, "stroke") ?? "#000000");
  const [width, setWidth] = createSignal<number>(props.item.strokeWidth ?? 1);
  const [cap, setCap] = createSignal<string>((props.item.strokeCap as string) ?? "butt");
  const [join, setJoin] = createSignal<string>((props.item.strokeJoin as string) ?? "miter");
  const [dash, setDash] = createSignal<string>(
    props.item.dashArray && props.item.dashArray.length > 0
      ? Array.from(props.item.dashArray).join(", ")
      : "",
  );
  return (
    <Section title="Stroke">
      <ColorRow
        value={hex()}
        onChange={(v) => {
          setHex(v);
          if (!props.scope) return;
          props.apply((item) => {
            item.strokeColor = new props.scope!.Color(v);
          });
        }}
      />
      <Row label={`Width (${width().toFixed(1)} px)`}>
        <NumberStub
          label="width"
          value={width()}
          min={0}
          max={64}
          step={0.5}
          onChange={(v) => {
            setWidth(v);
            props.apply((item) => {
              item.strokeWidth = v;
            });
          }}
        />
      </Row>
      <Row label="Cap">
        <ToggleButtons
          options={[
            { value: "butt", label: "Butt" },
            { value: "round", label: "Round" },
            { value: "square", label: "Square" },
          ]}
          value={cap()}
          onChange={(v) => {
            setCap(v);
            props.apply((item) => {
              (item as paper.Item & { strokeCap: string }).strokeCap = v;
            });
          }}
        />
      </Row>
      <Row label="Join">
        <ToggleButtons
          options={[
            { value: "miter", label: "Miter" },
            { value: "round", label: "Round" },
            { value: "bevel", label: "Bevel" },
          ]}
          value={join()}
          onChange={(v) => {
            setJoin(v);
            props.apply((item) => {
              (item as paper.Item & { strokeJoin: string }).strokeJoin = v;
            });
          }}
        />
      </Row>
      <Row label='Dash (CSV, e.g. "5, 5")'>
        <input
          type="text"
          value={dash()}
          onInput={(e) => setDash(e.currentTarget.value)}
          onBlur={() => {
            const arr = parseDashCsv(dash());
            props.apply((item) => {
              item.dashArray = arr;
            });
          }}
          spellcheck={false}
          class="h-7 w-full rounded border px-2 font-mono text-xs"
          style={{
            "background-color": "var(--vm-surface-2)",
            "border-color": "var(--vm-border)",
            color: "var(--vm-text)",
          }}
        />
      </Row>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Transform section
// ─────────────────────────────────────────────────────────────────────────────

const TransformSection: Component<{
  item: paper.Item;
  scope: paper.PaperScope | null;
  apply: (fn: (item: paper.Item) => void) => void;
}> = (props) => {
  const b = () => props.item.bounds;
  const [lock, setLock] = createSignal(false);

  const newPoint = (x: number, y: number, item: paper.Item) => {
    // Prefer the panel's tracked scope, fall back to the item's own
    // project scope. Either works because all items currently live in
    // the same `VectorCanvas` PaperScope.
    if (props.scope) return new props.scope.Point(x, y);
    const s = (item.project as paper.Project & { _scope?: paper.PaperScope })._scope;
    return s ? new s.Point(x, y) : (item.position.clone().set?.(x, y), item.position);
  };

  return (
    <Section title="Transform">
      <div class="grid grid-cols-2 gap-2">
        <NumberStub
          label="X"
          value={b().topLeft.x}
          onChange={(v) =>
            props.apply((item) => {
              const cur = item.bounds;
              const dx = v - cur.topLeft.x;
              item.position = newPoint(item.position.x + dx, item.position.y, item);
            })
          }
        />
        <NumberStub
          label="Y"
          value={b().topLeft.y}
          onChange={(v) =>
            props.apply((item) => {
              const cur = item.bounds;
              const dy = v - cur.topLeft.y;
              item.position = newPoint(item.position.x, item.position.y + dy, item);
            })
          }
        />
        <NumberStub
          label="W"
          value={b().width}
          min={0.1}
          onChange={(v) => {
            const ratio = lock() ? v / Math.max(0.0001, b().width) : null;
            props.apply((item) => {
              const cur = item.bounds;
              const sx = v / Math.max(0.0001, cur.width);
              const sy = ratio !== null ? ratio : 1;
              item.scale(sx, sy, cur.topLeft);
            });
          }}
        />
        <NumberStub
          label="H"
          value={b().height}
          min={0.1}
          onChange={(v) => {
            const ratio = lock() ? v / Math.max(0.0001, b().height) : null;
            props.apply((item) => {
              const cur = item.bounds;
              const sy = v / Math.max(0.0001, cur.height);
              const sx = ratio !== null ? ratio : 1;
              item.scale(sx, sy, cur.topLeft);
            });
          }}
        />
      </div>
      <button
        type="button"
        onClick={() => setLock((v) => !v)}
        class="flex h-6 cursor-pointer items-center gap-1 self-start text-[11px]"
        style={{ color: lock() ? "var(--vm-accent)" : "var(--vm-text-muted)" }}
        title="Lock aspect ratio (W/H scale together)"
      >
        {lock() ? <Lock size={11} /> : <Unlock size={11} />}
        Lock aspect
      </button>
      <NumberStub
        label="Rotation (°)"
        value={Math.round(props.item.rotation ?? 0)}
        min={-360}
        max={360}
        onChange={(v) =>
          props.apply((item) => {
            const delta = v - (item.rotation ?? 0);
            item.rotate(delta, item.bounds.center);
          })
        }
      />
      <div class="grid grid-cols-2 gap-2">
        <NumberStub
          label="Skew X (°)"
          value={0}
          min={-89}
          max={89}
          onChange={(v) =>
            props.apply((item) => item.shear(Math.tan((v * Math.PI) / 180), 0, item.bounds.center))
          }
        />
        <NumberStub
          label="Skew Y (°)"
          value={0}
          min={-89}
          max={89}
          onChange={(v) =>
            props.apply((item) => item.shear(0, Math.tan((v * Math.PI) / 180), item.bounds.center))
          }
        />
      </div>
      <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
        Skew is incremental — typing 5° applies a 5° shear on top of the current transform.
      </p>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Live Corners
// ─────────────────────────────────────────────────────────────────────────────

const LiveCornersSection: Component<{
  item: paper.Item;
  scope: paper.PaperScope | null;
  apply: (fn: (item: paper.Item) => void) => void;
}> = (props) => {
  const current = () => (props.item.data?.cornerRadius as number | undefined) ?? 0;
  return (
    <Section title="Live Corners">
      <Row label={`Corner radius (${current().toFixed(1)} px)`}>
        <SliderStub
          min={0}
          max={Math.max(20, Math.min(props.item.bounds.width, props.item.bounds.height) / 2)}
          value={current()}
          onChange={(v) =>
            props.apply((item) => {
              if (!props.scope) return;
              rebuildRoundedRect(props.scope, item as paper.Path, v);
            })
          }
        />
      </Row>
      <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
        Per-corner unlock ships in a polish pass.
      </p>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Shared building blocks
// ─────────────────────────────────────────────────────────────────────────────

const Section: Component<{ title: string; children: any }> = (props) => (
  <section class="flex flex-col gap-2 border-t pt-2" style={{ "border-color": "var(--vm-border)" }}>
    <h4 class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text-muted)" }}>
      {props.title}
    </h4>
    {props.children}
  </section>
);

const Row: Component<{ label: string; children: any }> = (props) => (
  <div class="flex flex-col gap-1">
    <span class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
      {props.label}
    </span>
    {props.children}
  </div>
);

const ColorRow: Component<{ value: string; onChange: (hex: string) => void }> = (props) => (
  <div class="flex items-center gap-2">
    <input
      type="color"
      value={props.value}
      onInput={(e) => props.onChange(e.currentTarget.value.toUpperCase())}
      class="h-7 w-10 cursor-pointer rounded border"
      style={{ "border-color": "var(--vm-border-strong)" }}
    />
    <input
      type="text"
      value={props.value}
      onBlur={(e) => {
        const v = e.currentTarget.value.trim();
        if (/^#[0-9a-fA-F]{6}$/.test(v)) props.onChange(v.toUpperCase());
      }}
      spellcheck={false}
      class="h-7 flex-1 rounded border px-2 font-mono text-xs"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
        color: "var(--vm-text)",
      }}
    />
  </div>
);

const NumberStub: Component<{
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}> = (props) => (
  <NumberField
    minValue={props.min}
    maxValue={props.max}
    step={props.step ?? 1}
    rawValue={props.value}
    onRawValueChange={(v) => {
      if (Number.isFinite(v)) props.onChange(v);
    }}
    class="flex flex-col gap-0.5"
  >
    <NumberField.Label class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
      {props.label}
    </NumberField.Label>
    <NumberField.HiddenInput />
    <NumberField.Input
      class="h-7 w-full rounded border px-2 font-mono text-xs"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
        color: "var(--vm-text)",
      }}
    />
  </NumberField>
);

const ToggleButtons: Component<{
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}> = (props) => (
  <ToggleGroup
    value={props.value}
    onChange={(v) => v && props.onChange(v)}
    multiple={false}
    class="flex rounded border p-0.5"
    style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)" }}
  >
    <For each={props.options}>
      {(opt) => (
        <ToggleGroup.Item
          value={opt.value}
          class="flex-1 cursor-pointer rounded px-2 py-1 text-[11px]"
          style={{ color: "var(--vm-text-muted)" }}
        >
          {opt.label}
        </ToggleGroup.Item>
      )}
    </For>
  </ToggleGroup>
);

const SliderStub: Component<{
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}> = (props) => (
  <Slider
    minValue={props.min}
    maxValue={props.max}
    step={props.step ?? 1}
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

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function detectFillMode(item: paper.Item): FillMode {
  const f = item.fillColor as paper.Color | null;
  if (!f) return "none";
  const grad = (f as paper.Color & { gradient?: paper.Gradient }).gradient;
  if (grad) return grad.radial ? "radial" : "linear";
  return "solid";
}

function detectSolidHex(item: paper.Item, channel: "fill" | "stroke" = "fill"): string | null {
  const c = (channel === "fill" ? item.fillColor : item.strokeColor) as paper.Color | null;
  if (!c) return null;
  try {
    return c.toCSS(true).toUpperCase();
  } catch {
    return null;
  }
}

function detectStops(item: paper.Item): GradientStop[] | null {
  const f = item.fillColor as paper.Color | null;
  if (!f) return null;
  const grad = (f as paper.Color & { gradient?: paper.Gradient }).gradient;
  if (!grad || !grad.stops) return null;
  return grad.stops.map((s) => ({
    color: ((s as unknown as { color: paper.Color }).color).toCSS(true).toUpperCase(),
    offset: (s as unknown as { offset: number }).offset,
  }));
}

function buildGradient(
  scope: paper.PaperScope,
  item: paper.Item,
  stops: GradientStop[],
  radial: boolean,
  angleDeg: number,
): paper.Color {
  const bounds = item.bounds;
  const cx = bounds.center.x;
  const cy = bounds.center.y;
  const halfW = bounds.width / 2;
  const halfH = bounds.height / 2;
  let origin: [number, number];
  let destination: [number, number];
  if (radial) {
    origin = [cx, cy];
    destination = [cx + Math.max(halfW, halfH), cy];
  } else {
    const rad = (angleDeg * Math.PI) / 180;
    const r = Math.hypot(halfW, halfH);
    origin = [cx - r * Math.cos(rad), cy - r * Math.sin(rad)];
    destination = [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }
  return new scope.Color({
    gradient: {
      stops: stops.map((s) => [s.color, s.offset] as [string, number]),
      radial,
    },
    origin,
    destination,
  } as unknown as ConstructorParameters<typeof paper.Color>[0]);
}

function parseDashCsv(input: string): number[] {
  const parts = input.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
  const nums: number[] = [];
  for (const p of parts) {
    const n = parseFloat(p);
    if (Number.isFinite(n) && n >= 0) nums.push(n);
  }
  return nums;
}

function isRectangle(item: paper.Item): boolean {
  return (item.data && item.data.kind === "rect") === true;
}

function rebuildRoundedRect(scope: paper.PaperScope, path: paper.Path, radius: number) {
  const bounds = path.bounds.clone();
  const fresh = new scope.Path.Rectangle({ rectangle: bounds, radius });
  path.removeSegments();
  for (const seg of fresh.segments) {
    path.add(new scope.Segment(seg.point, seg.handleIn, seg.handleOut));
  }
  fresh.remove();
  path.data = { ...(path.data || {}), kind: "rect", cornerRadius: radius };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pathfinder
// ─────────────────────────────────────────────────────────────────────────────

const PATHFINDER_OPS: Array<{
  op: BooleanOp;
  label: string;
  Icon: Component<{ size?: number }>;
}> = [
  { op: "unite", label: "Unite", Icon: Combine },
  { op: "subtract", label: "Subtract", Icon: Minus },
  { op: "intersect", label: "Intersect", Icon: SquareDashed },
  { op: "exclude", label: "Exclude", Icon: Plus },
  { op: "divide", label: "Divide", Icon: Divide },
  { op: "trim", label: "Trim", Icon: Scissors },
];

const PathfinderSection: Component<{
  items: paper.Item[];
  scope: paper.PaperScope | null;
  onChange: () => void;
  api: VectorCanvasApi | null;
}> = (props) => {
  const ready = () => props.scope !== null && props.items.length >= 2;
  return (
    <Section title="Pathfinder">
      <Show
        when={ready()}
        fallback={
          <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
            Select two or more path items to combine.
          </p>
        }
      >
        <div class="grid grid-cols-3 gap-1.5">
          <For each={PATHFINDER_OPS}>
            {(entry) => (
              <ActionButton
                label={entry.label}
                Icon={entry.Icon}
                onClick={() => {
                  if (!props.scope) return;
                  applyBoolean(props.scope, props.items, entry.op);
                  props.onChange();
                }}
              />
            )}
          </For>
        </div>
      </Show>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Align
// ─────────────────────────────────────────────────────────────────────────────

const ALIGN_AXES: Array<{ axis: AlignAxis; label: string; Icon: Component<{ size?: number }> }> = [
  { axis: "left", label: "Left", Icon: AlignStartVertical },
  { axis: "centerH", label: "Center H", Icon: AlignCenterVertical },
  { axis: "right", label: "Right", Icon: AlignEndVertical },
  { axis: "top", label: "Top", Icon: AlignStartHorizontal },
  { axis: "centerV", label: "Center V", Icon: AlignCenterHorizontal },
  { axis: "bottom", label: "Bottom", Icon: AlignEndHorizontal },
];

const ALIGN_TO_OPTIONS: AlignTo[] = ["selection", "key", "artboard"];

const AlignSection: Component<{
  items: paper.Item[];
  scope: paper.PaperScope | null;
  onChange: () => void;
}> = (props) => {
  const ready = () => props.scope !== null && props.items.length > 0;
  return (
    <Section title="Align">
      <AlignToSelect />
      <Show
        when={ready()}
        fallback={
          <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
            Select at least one item.
          </p>
        }
      >
        <div class="grid grid-cols-6 gap-1">
          <For each={ALIGN_AXES}>
            {(entry) => (
              <IconButton
                title={entry.label}
                Icon={entry.Icon}
                onClick={() => {
                  if (!props.scope) return;
                  applyAlign(props.scope, props.items, entry.axis, vectorToolStore.alignTo);
                  props.onChange();
                }}
              />
            )}
          </For>
        </div>
      </Show>
    </Section>
  );
};

const AlignToSelect: Component = () => (
  <Select<AlignTo>
    value={vectorToolStore.alignTo}
    onChange={(v) => v && setVectorToolStore("alignTo", v)}
    options={ALIGN_TO_OPTIONS}
    itemComponent={(p) => (
      <Select.Item
        item={p.item}
        class="cursor-pointer rounded px-2 py-1 text-xs capitalize hover:bg-[var(--vm-surface-hover)]"
      >
        <Select.ItemLabel>{labelForAlignTo(p.item.rawValue)}</Select.ItemLabel>
      </Select.Item>
    )}
  >
    <Select.Trigger
      class="flex h-7 w-full items-center justify-between rounded border px-2 text-xs"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
        color: "var(--vm-text)",
      }}
    >
      <Select.Value<AlignTo>>{(s) => labelForAlignTo(s.selectedOption())}</Select.Value>
      <Select.Icon><ChevronDown size={12} /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Content
        class="z-50 rounded border p-1 shadow-md"
        style={{
          "background-color": "var(--vm-surface)",
          "border-color": "var(--vm-border)",
          "box-shadow": "var(--vm-shadow)",
        }}
      >
        <Select.Listbox class="flex flex-col" />
      </Select.Content>
    </Select.Portal>
  </Select>
);

function labelForAlignTo(v: AlignTo): string {
  if (v === "selection") return "Align to: Selection";
  if (v === "key") return "Align to: Key Object (topmost)";
  return "Align to: Artboard";
}

// ─────────────────────────────────────────────────────────────────────────────
// Distribute
// ─────────────────────────────────────────────────────────────────────────────

const DistributeSection: Component<{
  items: paper.Item[];
  scope: paper.PaperScope | null;
  onChange: () => void;
}> = (props) => {
  const ready = () => props.scope !== null && props.items.length >= 3;
  return (
    <Section title="Distribute">
      <Show
        when={ready()}
        fallback={
          <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
            Select three or more items to distribute spacing.
          </p>
        }
      >
        <div class="grid grid-cols-2 gap-1.5">
          <ActionButton
            label="Spacing H"
            Icon={ChevronsUpDown}
            onClick={() => {
              if (!props.scope) return;
              applyDistribute(props.scope, props.items, "horizontal");
              props.onChange();
            }}
          />
          <ActionButton
            label="Spacing V"
            Icon={ChevronsDownUp}
            onClick={() => {
              if (!props.scope) return;
              applyDistribute(props.scope, props.items, "vertical");
              props.onChange();
            }}
          />
        </div>
      </Show>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Arrange
// ─────────────────────────────────────────────────────────────────────────────

const ArrangeSection: Component<{ items: paper.Item[]; onChange: () => void }> = (props) => {
  const ready = () => props.items.length > 0;
  return (
    <Section title="Arrange">
      <Show
        when={ready()}
        fallback={
          <p class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
            Select at least one item to re-order.
          </p>
        }
      >
        <div class="grid grid-cols-2 gap-1.5">
          <ActionButton
            label="Forward"
            Icon={ArrowUpToLine}
            title="Bring Forward (Ctrl+])"
            onClick={() => {
              bringForward(props.items);
              props.onChange();
            }}
          />
          <ActionButton
            label="Backward"
            Icon={ArrowDownToLine}
            title="Send Backward (Ctrl+[)"
            onClick={() => {
              sendBackward(props.items);
              props.onChange();
            }}
          />
          <ActionButton
            label="To Front"
            Icon={ArrowUpToLine}
            title="Bring to Front (Ctrl+Shift+])"
            onClick={() => {
              bringToFront(props.items);
              props.onChange();
            }}
          />
          <ActionButton
            label="To Back"
            Icon={ArrowDownToLine}
            title="Send to Back (Ctrl+Shift+[)"
            onClick={() => {
              sendToBack(props.items);
              props.onChange();
            }}
          />
        </div>
      </Show>
    </Section>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Shared mini buttons
// ─────────────────────────────────────────────────────────────────────────────

const ActionButton: Component<{
  label: string;
  Icon: Component<{ size?: number }>;
  onClick: () => void;
  title?: string;
}> = (props) => (
  <button
    type="button"
    onClick={props.onClick}
    title={props.title ?? props.label}
    class="flex h-7 cursor-pointer items-center justify-center gap-1 rounded border text-[11px]"
    style={{
      "background-color": "var(--vm-surface)",
      "border-color": "var(--vm-border)",
      color: "var(--vm-text)",
    }}
    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface)")}
  >
    <props.Icon size={11} />
    {props.label}
  </button>
);

const IconButton: Component<{
  Icon: Component<{ size?: number }>;
  title: string;
  onClick: () => void;
}> = (props) => (
  <button
    type="button"
    onClick={props.onClick}
    title={props.title}
    class="grid h-7 w-7 cursor-pointer place-items-center rounded border"
    style={{
      "background-color": "var(--vm-surface)",
      "border-color": "var(--vm-border)",
      color: "var(--vm-text-muted)",
    }}
    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface)")}
  >
    <props.Icon size={13} />
  </button>
);
