import { For, Show, createSignal, type Component } from "solid-js";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { MousePointerClick } from "lucide-solid";
import { project } from "~/stores/projectStore";
import { ipc } from "~/lib/ipc";
import {
  ALL_FORMATS,
  FORMAT_LABELS,
  activePreset,
  makeExportFormat,
  resolveRasterSize,
  type FormatKind,
} from "~/stores/exportPresetsStore";

/**
 * Right column. Two responsibilities:
 *   1. Pick a format via a radial menu (8 wedges around the target).
 *   2. Trigger the actual export on click — we surface a Save As
 *      dialog rather than a true OS drag-out because Tauri 2 doesn't
 *      yet ship a first-party `start_drag` API for outbound files.
 *      The UI affordance (the "drag-target" tile + radial menu) is
 *      future-proofed so it can flip to real OS-drag the moment
 *      `webview.drag(...)` lands. See DECISIONS 068.
 */

const RADIAL_FORMATS: FormatKind[] = ["svg", "png", "pdf", "eps", "jpg", "webp", "tiff", "dxf"];

export const DragTarget: Component<{ onWrote: (msg: string) => void; onError: (msg: string) => void }> = (props) => {
  const [activeFormat, setActiveFormat] = createSignal<FormatKind>("svg");
  const [busy, setBusy] = createSignal(false);
  const onClick = async () => {
    if (busy() || !project.vector) return;
    const fmt = activeFormat();
    const name = stripExt(basename(project.source.path ?? "untitled")) + "." + fmt;
    let picked: string | null = null;
    try {
      picked = (await saveDialog({
        defaultPath: name,
        filters: [{ name: FORMAT_LABELS[fmt], extensions: [fmt] }],
      })) as string | null;
    } catch (e) {
      props.onError(`save dialog: ${(e as { message?: string })?.message ?? e}`);
      return;
    }
    if (!picked) return;
    setBusy(true);
    try {
      const preset = activePreset();
      const size = resolveRasterSize(
        preset?.resolution ?? { mode: "longest", value: 1024, unit: "px" },
        project.source.width || 1024,
        project.source.height || 1024,
      );
      const payload = makeExportFormat(fmt, preset?.opts[fmt] ?? {}, size);
      const result = await ipc.exportTo(project.vector!.svg, payload, picked);
      props.onWrote(`Saved ${basename(picked)} (${formatBytes(result.bytesWritten)})`);
    } catch (e) {
      props.onError((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside
      class="flex h-full min-h-0 w-72 shrink-0 flex-col gap-3 rounded-md border p-3"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <header>
        <h2 class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text-muted)" }}>
          Quick drop
        </h2>
        <p class="mt-0.5 text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
          Pick a wedge → click the centre to save in that format.
        </p>
      </header>
      <RadialPicker
        active={activeFormat()}
        onPick={setActiveFormat}
        onCenterClick={onClick}
        busy={busy()}
      />
      <div
        class="rounded border px-3 py-2 text-center text-[11px]"
        style={{ "background-color": "var(--vm-surface-2)", "border-color": "var(--vm-border)", color: "var(--vm-text-muted)" }}
      >
        <span style={{ color: "var(--vm-text)" }}>Active format: </span>
        <span class="font-mono uppercase">{FORMAT_LABELS[activeFormat()]}</span>
      </div>
      <Show when={!project.vector}>
        <div
          class="rounded border px-3 py-2 text-[10px]"
          style={{
            "border-color": "var(--vm-warning)",
            "background-color": "color-mix(in srgb, var(--vm-warning) 12%, transparent)",
            color: "var(--vm-warning)",
          }}
        >
          Vectorise a path first to enable the drop target.
        </div>
      </Show>
      <FormatLegend />
    </aside>
  );
};

/** SVG-based radial dial with 8 wedges. We avoid Kobalte's Menubar /
 *  ContextMenu here — neither lends itself to a continuously-hoverable
 *  pie, so we render bare SVG and translate cursor angle to format. */
const RadialPicker: Component<{
  active: FormatKind;
  onPick: (k: FormatKind) => void;
  onCenterClick: () => void;
  busy: boolean;
}> = (props) => {
  const SIZE = 220;
  const R_OUT = 95;
  const R_IN = 38;
  const WEDGE = 360 / RADIAL_FORMATS.length;
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const arc = (i: number) => {
    const startA = -90 - WEDGE / 2 + i * WEDGE;
    const endA = startA + WEDGE;
    const sx1 = cx + R_OUT * Math.cos(toRad(startA));
    const sy1 = cy + R_OUT * Math.sin(toRad(startA));
    const sx2 = cx + R_OUT * Math.cos(toRad(endA));
    const sy2 = cy + R_OUT * Math.sin(toRad(endA));
    const ix1 = cx + R_IN * Math.cos(toRad(endA));
    const iy1 = cy + R_IN * Math.sin(toRad(endA));
    const ix2 = cx + R_IN * Math.cos(toRad(startA));
    const iy2 = cy + R_IN * Math.sin(toRad(startA));
    return `M${sx1},${sy1} A${R_OUT},${R_OUT} 0 0 1 ${sx2},${sy2} L${ix1},${iy1} A${R_IN},${R_IN} 0 0 0 ${ix2},${iy2} Z`;
  };
  const labelPos = (i: number) => {
    const angle = -90 + i * WEDGE;
    const r = (R_OUT + R_IN) / 2;
    return { x: cx + r * Math.cos(toRad(angle)), y: cy + r * Math.sin(toRad(angle)) };
  };
  return (
    <div class="grid place-items-center">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <For each={RADIAL_FORMATS}>
          {(k, i) => {
            const isActive = () => props.active === k;
            return (
              <g style={{ cursor: "pointer" }} onClick={() => props.onPick(k)}>
                <path
                  d={arc(i())}
                  fill={isActive() ? "var(--vm-accent)" : "var(--vm-surface-2)"}
                  stroke="var(--vm-border)"
                  stroke-width={1}
                />
                <text
                  x={labelPos(i()).x}
                  y={labelPos(i()).y}
                  text-anchor="middle"
                  dominant-baseline="central"
                  style={{
                    "font-size": "11px",
                    "font-family": "var(--font-mono)",
                    fill: isActive() ? "var(--vm-accent-fg)" : "var(--vm-text)",
                    "pointer-events": "none",
                  }}
                >
                  {FORMAT_LABELS[k]}
                </text>
              </g>
            );
          }}
        </For>
        <circle
          cx={cx}
          cy={cy}
          r={R_IN - 2}
          fill={props.busy ? "var(--vm-surface-hover)" : "var(--vm-accent)"}
          style={{ cursor: project.vector ? "pointer" : "not-allowed", opacity: project.vector ? 1 : 0.4 }}
          onClick={() => project.vector && props.onCenterClick()}
        />
        <foreignObject
          x={cx - R_IN}
          y={cy - R_IN}
          width={R_IN * 2}
          height={R_IN * 2}
          style={{ "pointer-events": "none" }}
        >
          <div
            class="flex h-full w-full items-center justify-center"
            style={{ color: "var(--vm-accent-fg)" }}
          >
            <Show when={!props.busy} fallback={<span class="text-[10px]">…</span>}>
              <MousePointerClick size={20} />
            </Show>
          </div>
        </foreignObject>
      </svg>
    </div>
  );
};

const FormatLegend: Component = () => (
  <div class="mt-auto flex flex-col gap-1 pt-1">
    <span class="text-[10px] uppercase tracking-wider" style={{ color: "var(--vm-text-faint)" }}>
      All formats
    </span>
    <div class="flex flex-wrap gap-1">
      <For each={ALL_FORMATS}>
        {(k) => (
          <span
            class="rounded px-1.5 py-0.5 font-mono text-[10px]"
            style={{ "background-color": "var(--vm-surface-2)", color: "var(--vm-text-muted)" }}
          >
            {FORMAT_LABELS[k]}
          </span>
        )}
      </For>
    </div>
  </div>
);

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function basename(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(i + 1) : p;
}

function stripExt(p: string): string {
  const i = p.lastIndexOf(".");
  return i > 0 ? p.slice(0, i) : p;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
