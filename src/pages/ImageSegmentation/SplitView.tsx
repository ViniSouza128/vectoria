import { Show, type Component } from "solid-js";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Maximize2 } from "lucide-solid";
import { SegmentationOverlay } from "~/components/Canvas/SegmentationOverlay";
import { ConfidenceHeatmap } from "~/components/Canvas/ConfidenceHeatmap";
import type { PaletteEntry, SegmentationResult } from "~/lib/ipc";
import type { LayerVisibility } from "~/stores/projectStore";
import { createZoomPan, zoomPanCursor } from "~/lib/zoomPan";

interface SplitViewProps {
  sourcePath: string | null;
  width: number;
  height: number;
  palette: PaletteEntry[];
  segmentation: SegmentationResult | null;
  showHeatmap: boolean;
  heatmapThreshold: number;
  splitPct: number;
  layers: LayerVisibility;
  onSplitChange: (pct: number) => void;
}

/**
 * Bitmap on the left, segmentation on the right, draggable divider in
 * the middle. Both layers are absolute-positioned at full container
 * size with `object-fit: contain` so they pixel-align regardless of
 * container aspect.
 */
export const SplitView: Component<SplitViewProps> = (props) => {
  let container: HTMLDivElement | undefined;

  // Image natural size — falls back to (1,1) so the helper has
  // something to work with while the source loads.
  const zp = createZoomPan({
    containerRef: () => container ?? null,
    imgWidth: () => props.width || 1,
    imgHeight: () => props.height || 1,
  });

  const onDividerDown = (e: PointerEvent) => {
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const update = (clientX: number) => {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const x = clientX - rect.left;
      const pct = Math.max(0, Math.min(100, (x / rect.width) * 100));
      props.onSplitChange(pct);
    };
    update(e.clientX);
    const onMove = (ev: PointerEvent) => update(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      target.releasePointerCapture(ev.pointerId);
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
  };

  // The transformable layer is sized to the natural image dimensions
  // (top-left origin) so the zoom/pan transform behaves like every
  // other page. Overlays sit inside the same layer at width/height
  // = 100% of that pixel-sized box.
  const layerStyle = (): Record<string, string> => ({
    position: "absolute",
    left: "0",
    top: "0",
    width: `${props.width || 1}px`,
    height: `${props.height || 1}px`,
    "transform-origin": "0 0",
    transform: zp.transform(),
  });
  const fitStyle: Record<string, string> = {
    position: "absolute",
    left: "0",
    top: "0",
    width: "100%",
    height: "100%",
  };

  const showBitmap = () => props.layers.bitmap && props.sourcePath;
  const showSegments = () =>
    props.layers.segments && props.segmentation && props.palette.length > 0;

  return (
    <div
      ref={container}
      class="relative h-full w-full overflow-hidden rounded-md border"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
        "background-image":
          "linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border)), linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border))",
        "background-size": "24px 24px",
        "background-position": "0 0, 12px 12px",
        cursor: zoomPanCursor(zp.state),
        "touch-action": "none",
      }}
      onWheel={zp.onWheel}
      onPointerDown={zp.onPointerDown}
      onDblClick={zp.onDblClick}
    >
      <div style={layerStyle()}>
        <Show when={showBitmap()}>
          <img
            src={convertFileSrc(props.sourcePath!)}
            alt=""
            draggable={false}
            style={{
              ...fitStyle,
              "pointer-events": "none",
              "user-select": "none",
              "image-rendering": "pixelated",
            }}
          />
        </Show>
      </div>

      {/* Wrapper de clip em CONTAINER-space (não image-space). Assim o
         clip-path e o divisor compartilham o mesmo sistema de coords —
         a linha azul sempre cai exatamente sobre a divisa visual,
         independente de zoom/pan. */}
      <Show when={showSegments()}>
        <div
          class="absolute inset-0 overflow-hidden"
          style={{
            "clip-path": `inset(0 0 0 ${props.splitPct}%)`,
            "pointer-events": "none",
          }}
        >
          <div style={layerStyle()}>
            <SegmentationOverlay
              rle={props.segmentation!.rle_bytes}
              palette={props.palette}
              width={props.segmentation!.width}
              height={props.segmentation!.height}
              style={fitStyle}
            />
          </div>
        </div>
      </Show>

      <Show when={props.showHeatmap && props.segmentation}>
        <div class="pointer-events-none absolute inset-0">
          <div style={layerStyle()}>
            <ConfidenceHeatmap
              pngBytes={props.segmentation!.heatmap_png}
              style={{ ...fitStyle, "pointer-events": "none" }}
              opacity={0.7}
              threshold={props.heatmapThreshold}
            />
          </div>
        </div>
      </Show>

      <Show when={showSegments()}>
        <div
          class="absolute top-0 bottom-0 cursor-ew-resize touch-none"
          style={{
            left: `${props.splitPct}%`,
            width: "2px",
            "margin-left": "-1px",
            "background-color": "var(--vm-accent)",
            "box-shadow": "0 0 0 1px color-mix(in srgb, var(--vm-accent) 40%, transparent)",
          }}
          onPointerDown={onDividerDown}
        >
          <div
            class="absolute left-1/2 top-1/2 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
            style={{
              "background-color": "var(--vm-accent)",
              color: "var(--vm-accent-fg)",
              "font-size": "10px",
              "user-select": "none",
            }}
          >
            ⇿
          </div>
        </div>
      </Show>

      <button
        type="button"
        onClick={zp.fit}
        title="Reenquadrar (duplo-clique também)"
        class="absolute right-3 top-3 grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors"
        style={{
          "background-color": "color-mix(in srgb, var(--vm-surface) 92%, transparent)",
          color: "var(--vm-text-muted)",
          border: "1px solid var(--vm-border)",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.color = "var(--vm-text)")}
        onMouseLeave={(e) => (e.currentTarget.style.color = "var(--vm-text-muted)")}
      >
        <Maximize2 size={12} />
      </button>

      <Show when={!props.sourcePath}>
        <div
          class="grid h-full place-items-center text-sm"
          style={{ color: "var(--vm-text-faint)" }}
        >
          Carregue uma imagem primeiro.
        </div>
      </Show>

      <div
        class="absolute bottom-2 right-3 rounded px-2 py-1 text-xs"
        style={{
          "background-color": "color-mix(in srgb, var(--vm-surface) 92%, transparent)",
          color: "var(--vm-text-muted)",
          border: "1px solid var(--vm-border)",
        }}
      >
        {props.width}×{props.height}
        <Show when={props.segmentation}>{` · ${props.segmentation!.region_count} regiões`}</Show>
      </div>
    </div>
  );
};
