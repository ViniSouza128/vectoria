import {
  Show,
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  type Component,
} from "solid-js";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Maximize2, Eye } from "lucide-solid";
import { VectorOverlay } from "~/components/Canvas/VectorOverlay";
import { ConfidenceHeatmap } from "~/components/Canvas/ConfidenceHeatmap";
import { SegmentationOverlay } from "~/components/Canvas/SegmentationOverlay";
import { ipc } from "~/lib/ipc";
import { decodeHeatmap, sampleSync } from "~/lib/heatmap";
import { project, setProject } from "~/stores/projectStore";
import { createZoomPan, zoomPanCursor } from "~/lib/zoomPan";

interface HoverInfo {
  screenX: number;
  screenY: number;
  ix: number;
  iy: number;
  gap: number | null;
}

interface DecodedRef {
  width: number;
  height: number;
  data: Uint8Array;
}

export const Preview: Component<{ onRegionSelected: () => void }> = (props) => {
  let container: HTMLDivElement | undefined;
  const [hover, setHover] = createSignal<HoverInfo | null>(null);
  const [decoded, setDecoded] = createSignal<DecodedRef | null>(null);
  // Slider de antes (bitmap quantizado) / depois (vetor). 0 = só bitmap,
  // 100 = só vetor. Padrão 100 (mostra o vetor inteiro).
  const [splitPct, setSplitPct] = createSignal(100);
  // Hold-to-peek: segurar a tecla "v" alterna pra ver o bitmap por
  // baixo do vetor (release volta pro split atual). Convenção do
  // Photoshop / Affinity pra comparar antes-depois.
  const [peekBitmap, setPeekBitmap] = createSignal(false);
  const showVector = () => !peekBitmap();

  const zp = createZoomPan({
    containerRef: () => container ?? null,
    imgWidth: () => project.segmentation?.width ?? project.source.width ?? 1,
    imgHeight: () => project.segmentation?.height ?? project.source.height ?? 1,
  });

  createEffect(() => {
    const seg = project.segmentation;
    if (!seg || !seg.heatmap_png || seg.heatmap_png.length === 0) {
      setDecoded(null);
      return;
    }
    const png = seg.heatmap_png;
    setDecoded(null);
    void decodeHeatmap(png).then((c) => {
      if (project.segmentation?.heatmap_png === png) setDecoded(c);
    });
  });

  // Tecla "v" segurada → revela bitmap; ao soltar, volta pro vetor.
  // Filtra inputs/textareas pra não conflitar com formulários.
  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (document.activeElement as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.key === "v" && !e.repeat) setPeekBitmap(true);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === "v") setPeekBitmap(false);
  };
  onMount(() => {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
  });
  onCleanup(() => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    setHover(null);
  });

  const src = () => (project.source.path ? convertFileSrc(project.source.path) : null);

  const layerStyle = (): Record<string, string> => {
    const w = project.segmentation?.width ?? project.source.width ?? 1;
    const h = project.segmentation?.height ?? project.source.height ?? 1;
    return {
      position: "absolute",
      left: "0",
      top: "0",
      width: `${w}px`,
      height: `${h}px`,
      "transform-origin": "0 0",
      transform: zp.transform(),
    };
  };
  const fitStyle: Record<string, string> = {
    position: "absolute",
    left: "0",
    top: "0",
    width: "100%",
    height: "100%",
  };

  const onMove = (e: PointerEvent) => {
    if (!container) return;
    const seg = project.segmentation;
    if (!seg) return;
    const coords = zp.screenToImage(e.clientX, e.clientY, container, seg.width, seg.height);
    if (!coords) {
      setHover(null);
      return;
    }
    let gap: number | null = null;
    const cache = decoded();
    if (cache) gap = sampleSync(cache, coords.ix, coords.iy);
    setHover({ screenX: e.clientX, screenY: e.clientY, ix: coords.ix, iy: coords.iy, gap });
  };

  const onLeave = () => setHover(null);

  const onClick = async (e: PointerEvent) => {
    if (!container) return;
    const seg = project.segmentation;
    if (!seg) return;
    if (zp.state.panning() || zp.state.spaceHeld()) return;
    const coords = zp.screenToImage(e.clientX, e.clientY, container, seg.width, seg.height);
    if (!coords) return;
    try {
      const rid = await ipc.regionAt(seg.width, seg.height, seg.rle_bytes, coords.ix, coords.iy);
      if (rid === null) return;
      setProject("smoothingUi", "selectedRegionId", rid);
      props.onRegionSelected();
    } catch {
      /* swallow */
    }
  };

  return (
    <div
      ref={container}
      class="relative min-h-0 overflow-hidden rounded-md border"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
        "background-image":
          "linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border)), linear-gradient(45deg, var(--vm-border) 25%, transparent 25%, transparent 75%, var(--vm-border) 75%, var(--vm-border))",
        "background-size": "24px 24px",
        "background-position": "0 0, 12px 12px",
        cursor: zoomPanCursor(zp.state, project.vector ? "crosshair" : "default"),
        "touch-action": "none",
      }}
      onWheel={zp.onWheel}
      onPointerDown={zp.onPointerDown}
      onDblClick={zp.onDblClick}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onClick={(e) => void onClick(e as unknown as PointerEvent)}
    >
      <Show
        when={src()}
        fallback={
          <div class="grid h-full place-items-center text-sm" style={{ color: "var(--vm-text-faint)" }}>
            Carregue uma imagem primeiro.
          </div>
        }
      >
        {(_s) => (
          <>
            {/* Bitmap base = segmentação EDITADA (não o source cru).
               Assim os traços do pincel feitos em Editar Segmentação
               aparecem aqui também. Sem isso, o user via o desenho
               original "fantasma" embaixo do vetor. */}
            <div style={layerStyle()}>
              <Show when={project.segmentation && project.palette.length > 0}>
                <SegmentationOverlay
                  rle={project.segmentation!.rle_bytes}
                  palette={project.palette}
                  width={project.segmentation!.width}
                  height={project.segmentation!.height}
                  style={fitStyle}
                />
              </Show>
              <Show
                when={
                  project.smoothingUi.showHeatmap &&
                  project.segmentation &&
                  project.segmentation.heatmap_png.length > 0
                }
              >
                <ConfidenceHeatmap
                  pngBytes={project.segmentation!.heatmap_png}
                  opacity={0.55}
                  threshold={project.smoothingUi.heatmapThreshold}
                  style={{ ...fitStyle, "pointer-events": "none" }}
                />
              </Show>
            </div>
            {/* Vetor renderizado num wrapper container-space que pode
               ser clipado pelo slider antes/depois. Hold-V revela
               apenas o bitmap. */}
            <Show when={project.vector && showVector()}>
              {(v) => (
                <div
                  class="pointer-events-none absolute inset-0 overflow-hidden"
                  style={{ "clip-path": `inset(0 ${100 - splitPct()}% 0 0)` }}
                >
                  <div style={layerStyle()}>
                    <VectorOverlay svg={v().svg} />
                  </div>
                </div>
              )}
            </Show>
          </>
        )}
      </Show>
      <Show when={project.vector && !peekBitmap()}>
        <SplitDivider
          pct={splitPct()}
          onChange={setSplitPct}
          containerRef={() => container ?? null}
        />
      </Show>
      <Show when={peekBitmap()}>
        <div
          class="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded px-2 py-1 text-[11px]"
          style={{
            "background-color": "color-mix(in srgb, var(--vm-warning) 35%, var(--vm-surface))",
            border: "1px solid var(--vm-warning)",
            color: "var(--vm-text)",
            "z-index": "11",
          }}
        >
          <Eye size={11} /> Bitmap (segure V)
        </div>
      </Show>
      <Show when={project.smoothingUi.selectedRegionId !== null}>
        <SelectedRegionBadge regionId={project.smoothingUi.selectedRegionId!} />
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
          "z-index": "10",
        }}
      >
        <Maximize2 size={12} />
      </button>
      <Show when={project.smoothingUi.showHeatmap ? hover() : null}>
        {(h) => (
          <Show when={h().gap !== null}>
            <div
              class="pointer-events-none fixed z-50 rounded px-2 py-1 text-[11px] tabular-nums"
              style={{
                left: `${h().screenX + 12}px`,
                top: `${h().screenY + 12}px`,
                "background-color": "color-mix(in srgb, var(--vm-surface) 92%, transparent)",
                border: "1px solid var(--vm-border)",
                color: "var(--vm-text)",
              }}
            >
              gap {h().gap}/255 · ({h().ix}, {h().iy})
            </div>
          </Show>
        )}
      </Show>
    </div>
  );
};

const SelectedRegionBadge: Component<{ regionId: number }> = (props) => {
  return (
    <div
      class="absolute left-2 top-2 rounded border px-2 py-1 text-[10px]"
      style={{
        "background-color": "color-mix(in srgb, var(--vm-accent) 25%, var(--vm-surface))",
        "border-color": "var(--vm-accent)",
        color: "var(--vm-text)",
      }}
    >
      Região #{props.regionId} selecionada — ajuste a suavização no painel lateral
    </div>
  );
};

// Note: the old `screenToImage` (object-fit:contain math) was
// replaced by `zp.screenToImage` from `~/lib/zoomPan` so the
// click-to-pick-region path respects the current transform.

/** Linha vertical arrastável que define o split antes/depois. Vive no
 *  espaço do container (não da imagem) pra ficar alinhada com o
 *  clip-path do vetor independente de zoom/pan. */
const SplitDivider: Component<{
  pct: number;
  onChange: (n: number) => void;
  containerRef: () => HTMLElement | null;
}> = (props) => {
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const update = (cx: number) => {
      const c = props.containerRef();
      if (!c) return;
      const r = c.getBoundingClientRect();
      const x = cx - r.left;
      props.onChange(Math.max(0, Math.min(100, (x / r.width) * 100)));
    };
    update(e.clientX);
    const move = (ev: PointerEvent) => update(ev.clientX);
    const up = (ev: PointerEvent) => {
      try {
        target.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div
      class="absolute top-0 bottom-0 cursor-ew-resize touch-none"
      style={{
        left: `${props.pct}%`,
        width: "2px",
        "margin-left": "-1px",
        "background-color": "var(--vm-accent)",
        "box-shadow": "0 0 0 1px color-mix(in srgb, var(--vm-accent) 40%, transparent)",
        "z-index": "9",
      }}
      onPointerDown={onDown}
      title="Arraste pra comparar bitmap (esquerda) × vetor (direita). Segure V pra revelar só o bitmap."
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
  );
};
