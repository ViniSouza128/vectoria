import { For, Show, createMemo, type Component } from "solid-js";
import { vectorViewStore } from "~/stores/vectorViewStore";

interface Props {
  api: { scope: paper.PaperScope } | null;
  /** Container pixel dimensions for the canvas viewport. */
  width: number;
  height: number;
  /** Optional handler when the user drags off a ruler into the canvas
   *  area — used to drop a fresh guide line. */
  onDropGuide?: (orientation: "horizontal" | "vertical", projectCoord: number) => void;
}

const RULER_SIZE = 18;

/**
 * Top + left ruler bars rendered with SVG overlays. Re-renders
 * reactively via `vectorViewStore.viewTick` (VectorCanvas bumps it on
 * every zoom / pan / fit). Tick density adapts to zoom — see
 * `idealStep` for the powers-of-10 / 5 / 2 cascade.
 */
export const VectorRulers: Component<Props> = (props) => {
  const scope = () => {
    void vectorViewStore.viewTick;
    return props.api?.scope ?? null;
  };
  const view = () => scope()?.view ?? null;

  const projectToTop = createMemo(() => {
    const s = scope();
    const v = view();
    if (!s || !v || props.width <= 0) return null;
    return computeRange(s, v, props.width, "x");
  });

  const projectToLeft = createMemo(() => {
    const s = scope();
    const v = view();
    if (!s || !v || props.height <= 0) return null;
    return computeRange(s, v, props.height, "y");
  });

  const onMouseDown = (orientation: "horizontal" | "vertical") => (e: MouseEvent) => {
    if (!props.onDropGuide) return;
    e.preventDefault();
    let lastValue = 0;
    const containerRect = (e.currentTarget as HTMLElement)?.parentElement?.getBoundingClientRect() ?? null;
    const onMove = (ev: MouseEvent) => {
      const s = scope();
      const v = view();
      if (!s || !v || !containerRect) return;
      if (orientation === "horizontal") {
        const localY = ev.clientY - containerRect.top - RULER_SIZE;
        const p = v.viewToProject(new s.Point(0, localY));
        lastValue = p.y;
      } else {
        const localX = ev.clientX - containerRect.left - RULER_SIZE;
        const p = v.viewToProject(new s.Point(localX, 0));
        lastValue = p.x;
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      props.onDropGuide?.(orientation, lastValue);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <Show when={vectorViewStore.rulers}>
      {/* Corner square covering the intersection of the two rulers. */}
      <div
        class="pointer-events-none absolute left-0 top-0 z-10"
        style={{
          width: `${RULER_SIZE}px`,
          height: `${RULER_SIZE}px`,
          "background-color": "var(--vm-surface-2)",
          "border-right": "1px solid var(--vm-border)",
          "border-bottom": "1px solid var(--vm-border)",
        }}
      />
      <RulerBar
        kind="top"
        size={RULER_SIZE}
        length={props.width}
        range={projectToTop()}
        onMouseDown={onMouseDown("horizontal")}
      />
      <RulerBar
        kind="left"
        size={RULER_SIZE}
        length={props.height}
        range={projectToLeft()}
        onMouseDown={onMouseDown("vertical")}
      />
    </Show>
  );
};

interface Range {
  start: number;
  end: number;
  /** Pixels-per-project-unit along the axis. */
  ppu: number;
  /** Tick step in project units. */
  step: number;
  /** Major tick every N steps. */
  major: number;
}

function computeRange(
  scope: paper.PaperScope,
  v: paper.View,
  viewportPx: number,
  axis: "x" | "y",
): Range {
  const a = v.viewToProject(new scope.Point(0, 0));
  const b = v.viewToProject(new scope.Point(axis === "x" ? viewportPx : 0, axis === "x" ? 0 : viewportPx));
  const start = axis === "x" ? a.x : a.y;
  const end = axis === "x" ? b.x : b.y;
  const ppu = viewportPx / Math.max(0.0001, Math.abs(end - start));
  const step = idealStep(60 / ppu);
  return { start, end, ppu, step, major: 5 };
}

/** Pick a 1/2/5×10^n step closest to `targetUnits` so ticks render
 *  ~60 px apart at the current zoom. */
function idealStep(targetUnits: number): number {
  if (targetUnits <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(targetUnits)));
  const r = targetUnits / mag;
  if (r < 1.5) return mag;
  if (r < 3.5) return 2 * mag;
  if (r < 7.5) return 5 * mag;
  return 10 * mag;
}

const RulerBar: Component<{
  kind: "top" | "left";
  size: number;
  length: number;
  range: Range | null;
  onMouseDown: (e: MouseEvent) => void;
}> = (props) => {
  const ticks = createMemo(() => buildTicks(props.range, props.length));
  if (!props.range || props.length <= 0) return null;
  const horizontal = () => props.kind === "top";
  return (
    <div
      class="absolute z-10 select-none"
      style={{
        left: horizontal() ? `${props.size}px` : "0",
        top: horizontal() ? "0" : `${props.size}px`,
        width: horizontal() ? `${props.length}px` : `${props.size}px`,
        height: horizontal() ? `${props.size}px` : `${props.length}px`,
        "background-color": "var(--vm-surface-2)",
        "border-bottom": horizontal() ? "1px solid var(--vm-border)" : "none",
        "border-right": horizontal() ? "none" : "1px solid var(--vm-border)",
        cursor: horizontal() ? "ns-resize" : "ew-resize",
      }}
      onMouseDown={props.onMouseDown}
    >
      <svg
        width={horizontal() ? props.length : props.size}
        height={horizontal() ? props.size : props.length}
        class="pointer-events-none block"
      >
        <For each={ticks()}>
          {(t) =>
            horizontal() ? (
              <>
                <line
                  x1={t.pos}
                  y1={t.major ? 4 : props.size - 6}
                  x2={t.pos}
                  y2={props.size}
                  stroke="var(--vm-text-faint)"
                  stroke-width={t.major ? 1 : 0.5}
                />
                <Show when={t.major}>
                  <text
                    x={t.pos + 2}
                    y={props.size - 6}
                    fill="var(--vm-text-faint)"
                    style={{ "font-size": "9px", "font-family": "var(--font-mono)" }}
                  >
                    {Math.round(t.value)}
                  </text>
                </Show>
              </>
            ) : (
              <>
                <line
                  x1={t.major ? 4 : props.size - 6}
                  y1={t.pos}
                  x2={props.size}
                  y2={t.pos}
                  stroke="var(--vm-text-faint)"
                  stroke-width={t.major ? 1 : 0.5}
                />
                <Show when={t.major}>
                  <text
                    x={2}
                    y={t.pos - 2}
                    fill="var(--vm-text-faint)"
                    style={{ "font-size": "9px", "font-family": "var(--font-mono)" }}
                  >
                    {Math.round(t.value)}
                  </text>
                </Show>
              </>
            )
          }
        </For>
      </svg>
    </div>
  );
};

interface Tick {
  pos: number;
  value: number;
  major: boolean;
}

function buildTicks(range: Range | null, viewportPx: number): Tick[] {
  if (!range) return [];
  const out: Tick[] = [];
  const startTick = Math.floor(range.start / range.step) * range.step;
  const endTick = Math.ceil(range.end / range.step) * range.step;
  let i = 0;
  for (let v = startTick; v <= endTick && i < 500; v += range.step, i++) {
    const pos = (v - range.start) * range.ppu;
    if (pos < -1 || pos > viewportPx + 1) continue;
    out.push({ pos, value: v, major: Math.abs(Math.round(v / range.step) % range.major) === 0 });
  }
  return out;
}
