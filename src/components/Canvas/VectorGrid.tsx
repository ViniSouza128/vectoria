import { For, Show, createMemo, type Component } from "solid-js";
import { vectorViewStore } from "~/stores/vectorViewStore";

interface Props {
  api: { scope: paper.PaperScope } | null;
  width: number;
  height: number;
}

const MAJOR_STROKE = "rgba(0, 0, 0, 0.18)";
const MINOR_STROKE = "rgba(0, 0, 0, 0.07)";

/**
 * Grid overlay rendered as a single SVG above the paper canvas. Lines
 * are drawn in screen space — for project-space alignment we map the
 * grid's project-unit lattice via the current `paper.view` transform
 * and re-render whenever `viewTick` bumps.
 */
export const VectorGrid: Component<Props> = (props) => {
  const visible = () => vectorViewStore.grid;

  const lines = createMemo(() => {
    void vectorViewStore.viewTick;
    if (!visible()) return null;
    const scope = props.api?.scope;
    const view = scope?.view;
    if (!scope || !view || props.width <= 0 || props.height <= 0) return null;
    const step = Math.max(1, vectorViewStore.gridSize);
    const majorEvery = Math.max(1, vectorViewStore.gridMajorEvery);
    const tl = view.viewToProject(new scope.Point(0, 0));
    const br = view.viewToProject(new scope.Point(props.width, props.height));

    // Skip when sub-pixel density would just smear into a grey wash.
    const ppu = props.width / Math.max(0.0001, Math.abs(br.x - tl.x));
    if (step * ppu < 4) return null;

    const verticals: { x: number; major: boolean }[] = [];
    const horizontals: { y: number; major: boolean }[] = [];

    const xStart = Math.floor(tl.x / step) * step;
    const xEnd = Math.ceil(br.x / step) * step;
    for (let x = xStart; x <= xEnd; x += step) {
      const sx = view.projectToView(new scope.Point(x, 0)).x;
      if (sx < -1 || sx > props.width + 1) continue;
      verticals.push({ x: sx, major: Math.round(x / step) % majorEvery === 0 });
    }
    const yStart = Math.floor(tl.y / step) * step;
    const yEnd = Math.ceil(br.y / step) * step;
    for (let y = yStart; y <= yEnd; y += step) {
      const sy = view.projectToView(new scope.Point(0, y)).y;
      if (sy < -1 || sy > props.height + 1) continue;
      horizontals.push({ y: sy, major: Math.round(y / step) % majorEvery === 0 });
    }
    return { verticals, horizontals };
  });

  return (
    <Show when={lines()}>
      {(data) => (
        <svg
          class="pointer-events-none absolute inset-0"
          width={props.width}
          height={props.height}
          style={{ "z-index": "5" }}
        >
          <For each={data().verticals}>
            {(v) => (
              <line
                x1={v.x}
                y1={0}
                x2={v.x}
                y2={props.height}
                stroke={v.major ? MAJOR_STROKE : MINOR_STROKE}
                stroke-width={1}
              />
            )}
          </For>
          <For each={data().horizontals}>
            {(h) => (
              <line
                x1={0}
                y1={h.y}
                x2={props.width}
                y2={h.y}
                stroke={h.major ? MAJOR_STROKE : MINOR_STROKE}
                stroke-width={1}
              />
            )}
          </For>
        </svg>
      )}
    </Show>
  );
};
