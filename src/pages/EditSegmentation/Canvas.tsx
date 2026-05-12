import { For, Show, createEffect, type Component } from "solid-js";
import { Maximize2 } from "lucide-solid";
import { convertFileSrc } from "@tauri-apps/api/core";
import { project, type Layer } from "~/stores/projectStore";
import { toolStore } from "~/stores/toolStore";
import type { ShapePreview } from "~/stores/toolStore";
import { SegmentationOverlay } from "~/components/Canvas/SegmentationOverlay";
import type { ZoomPanApi } from "~/lib/zoomPan";

interface CanvasProps {
  cursor: string;
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onPointerLeave: (e: PointerEvent) => void;
  bindRef: (el: HTMLElement) => void;
  zp: ZoomPanApi;
}

// Camadas agora vivem dentro de um wrapper de tamanho natural da
// imagem (width/height em px = seg.width/height) que é transformado
// pelo zoom-pan. Cada layer interna usa width/height: 100% pra preencher
// esse box — sem object-fit, já que o box agora tem a proporção exata
// da imagem.
const fitStyle: Record<string, string> = {
  position: "absolute",
  left: "0",
  top: "0",
  width: "100%",
  height: "100%",
};

export const Canvas: Component<CanvasProps> = (props) => {
  const src = () => (project.source.path ? convertFileSrc(project.source.path) : null);
  const segW = () => project.segmentation?.width ?? project.source.width ?? 1;
  const segH = () => project.segmentation?.height ?? project.source.height ?? 1;

  const layerStyle = (): Record<string, string> => ({
    position: "absolute",
    left: "0",
    top: "0",
    width: `${segW()}px`,
    height: `${segH()}px`,
    "transform-origin": "0 0",
    transform: props.zp.transform(),
  });

  const onPointerDown = (e: PointerEvent) => {
    props.zp.onPointerDown(e);
    if (props.zp.state.panning()) return;
    props.onPointerDown(e);
  };

  return (
    <main
      ref={props.bindRef}
      class="relative min-h-0 flex-1 overflow-hidden rounded-lg border"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
        cursor: props.cursor,
        "background-image":
          "linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border)), linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border))",
        "background-size": "24px 24px",
        "background-position": "0 0, 12px 12px",
        "touch-action": "none",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerUp}
      onPointerLeave={props.onPointerLeave}
      onWheel={props.zp.onWheel}
      onDblClick={props.zp.onDblClick}
    >
      <Show
        when={src() && project.segmentation && project.palette.length > 0}
        fallback={
          <div
            class="grid h-full place-items-center text-sm"
            style={{ color: "var(--vm-text-faint)" }}
          >
            <Show
              when={!src()}
              fallback={
                <span>
                  Run segmentation first — go back to <strong>Image Segmentation</strong>.
                </span>
              }
            >
              <span>Load an image to begin.</span>
            </Show>
          </div>
        }
      >
        <div style={layerStyle()}>
          <CompositeLayers />
          <SelectionOverlay />
          <PreviewOverlay />
          <ZapHoverOverlay />
        </div>
      </Show>
      <button
        type="button"
        onClick={props.zp.fit}
        title="Reenquadrar (duplo-clique também)"
        class="absolute right-3 top-3 grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors"
        style={{
          "background-color": "color-mix(in srgb, var(--vm-surface) 92%, transparent)",
          color: "var(--vm-text-muted)",
          border: "1px solid var(--vm-border)",
          "z-index": "10",
        }}
      >
        <Maximize2 size={12} />
      </button>
    </main>
  );
};

const CompositeLayers: Component = () => {
  return (
    <div class="absolute inset-0">
      <For each={project.layerStack.layers}>
        {(layer) => (
          <Show when={layer.visible}>
            <div
              class="absolute inset-0"
              style={{
                opacity: String(layer.opacity),
                "mix-blend-mode": cssBlend(layer.blend),
                "pointer-events": "none",
              }}
            >
              <LayerContent layer={layer} />
            </div>
          </Show>
        )}
      </For>
    </div>
  );
};

const LayerContent: Component<{ layer: Layer }> = (props) => {
  return (
    <Show when={project.segmentation}>
      {(seg) => {
        switch (props.layer.kind) {
          case "bitmap": {
            const src = project.source.path ? convertFileSrc(project.source.path) : null;
            return src ? <img src={src} alt="" draggable={false} style={fitStyle} /> : null;
          }
          case "user-edits":
            return null;
          case "background":
          case "segmentation":
          case "fills":
          case "custom":
          default:
            return (
              <SegmentationOverlay
                rle={seg().rle_bytes}
                palette={project.palette}
                width={seg().width}
                height={seg().height}
                style={fitStyle}
              />
            );
        }
      }}
    </Show>
  );
};

const SelectionOverlay: Component = () => {
  let canvas: HTMLCanvasElement | undefined;
  createEffect(() => {
    if (!canvas) return;
    const sel = toolStore.selection;
    if (!sel.pixels || sel.pixels.length === 0 || !sel.width || !sel.height) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }
    canvas.width = sel.width;
    canvas.height = sel.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(sel.width, sel.height);
    const pixels = sel.pixels;
    for (let i = 0; i < pixels.length; i++) {
      const off = (pixels[i] ?? 0) * 4;
      img.data[off] = 255;
      img.data[off + 1] = 230;
      img.data[off + 2] = 80;
      img.data[off + 3] = 110;
    }
    ctx.putImageData(img, 0, 0);
  });
  return <canvas ref={canvas} style={{ ...fitStyle, "pointer-events": "none" }} />;
};

const PreviewOverlay: Component = () => {
  const seg = () => project.segmentation;
  const previewColor = () => {
    const idx = project.paletteUi.selectedIndex ?? 0;
    const e = project.palette[idx];
    if (!e) return "var(--vm-accent)";
    return `rgb(${e.rgb[0]}, ${e.rgb[1]}, ${e.rgb[2]})`;
  };
  return (
    <Show when={toolStore.preview && seg()}>
      {(_) => (
        <svg
          viewBox={`0 0 ${seg()!.width} ${seg()!.height}`}
          preserveAspectRatio="xMidYMid meet"
          style={{ ...fitStyle, "pointer-events": "none" }}
        >
          <PreviewShape p={toolStore.preview!} colour={previewColor()} />
        </svg>
      )}
    </Show>
  );
};

const PreviewShape: Component<{ p: ShapePreview; colour: string }> = (props) => {
  const sw = () => Math.max(1, Math.round((project.segmentation?.width ?? 1024) / 512));
  const dash = () => `${4 * sw()} ${2 * sw()}`;
  return (
    <Show when={true}>
      {(() => {
        const p = props.p;
        switch (p.kind) {
          case "line": {
            return (
              <line
                x1={p.x0}
                y1={p.y0}
                x2={p.x1}
                y2={p.y1}
                stroke={props.colour}
                stroke-width={sw()}
                stroke-dasharray={dash()}
                opacity="0.9"
              />
            );
          }
          case "rect": {
            return (
              <rect
                x={Math.min(p.x0, p.x1)}
                y={Math.min(p.y0, p.y1)}
                width={Math.abs(p.x1 - p.x0)}
                height={Math.abs(p.y1 - p.y0)}
                fill="none"
                stroke={props.colour}
                stroke-width={sw()}
                stroke-dasharray={dash()}
                opacity="0.9"
              />
            );
          }
          case "ellipse": {
            const cx = (p.x0 + p.x1) / 2;
            const cy = (p.y0 + p.y1) / 2;
            return (
              <ellipse
                cx={cx}
                cy={cy}
                rx={Math.abs(p.x1 - p.x0) / 2}
                ry={Math.abs(p.y1 - p.y0) / 2}
                fill="none"
                stroke={props.colour}
                stroke-width={sw()}
                stroke-dasharray={dash()}
                opacity="0.9"
              />
            );
          }
          case "ring": {
            const cx = (p.x0 + p.x1) / 2;
            const cy = (p.y0 + p.y1) / 2;
            const r = Math.max(Math.abs(p.x1 - p.x0) / 2, Math.abs(p.y1 - p.y0) / 2);
            return (
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={props.colour}
                stroke-width={sw()}
                stroke-dasharray={dash()}
                opacity="0.9"
              />
            );
          }
          case "star":
          case "polygon": {
            const r = Math.hypot(p.x1 - p.x0, p.y1 - p.y0);
            return (
              <circle
                cx={p.x0}
                cy={p.y0}
                r={r}
                fill="none"
                stroke={props.colour}
                stroke-width={sw()}
                stroke-dasharray={dash()}
                opacity="0.9"
              />
            );
          }
          case "zap":
          default:
            return null;
        }
      })()}
    </Show>
  );
};

const ZapHoverOverlay: Component = () => {
  const seg = () => project.segmentation;
  const h = () => toolStore.hover;
  return (
    <Show
      when={toolStore.activeToolId === "zap" && h() && seg() && !toolStore.preview}
    >
      <svg
        viewBox={`0 0 ${seg()!.width} ${seg()!.height}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ ...fitStyle, "pointer-events": "none" }}
      >
        <line
          x1={h()!.x}
          y1={0}
          x2={h()!.x}
          y2={seg()!.height}
          stroke="var(--vm-accent)"
          stroke-width={Math.max(1, Math.round(seg()!.width / 512))}
          stroke-dasharray="6 4"
          opacity="0.85"
        />
        <line
          x1={0}
          y1={h()!.y}
          x2={seg()!.width}
          y2={h()!.y}
          stroke="var(--vm-accent)"
          stroke-width={Math.max(1, Math.round(seg()!.width / 512))}
          stroke-dasharray="6 4"
          opacity="0.4"
        />
      </svg>
    </Show>
  );
};

function cssBlend(b: Layer["blend"]): "normal" | "multiply" | "screen" | "overlay" {
  return b;
}
