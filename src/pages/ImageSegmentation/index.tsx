import {
  Show,
  For,
  createSignal,
  createEffect,
  on,
  onCleanup,
  type Component,
} from "solid-js";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers as LayersIcon,
  Pencil,
  PenTool,
  Sparkles,
} from "lucide-solid";
import { ipc, type AaRejection } from "~/lib/ipc";
import {
  project,
  setProject,
  type LayerKey,
  type LayerVisibility,
} from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { useShortcut } from "~/lib/shortcuts";
import { SplitView } from "./SplitView";
import { Controls } from "./Controls";
import { t } from "~/i18n";

const AUTO_UPDATE_DEBOUNCE_MS = 350;

/** Effective min-pixels = base × (1 + (100-complexity)/50).
 *   complexity = 100 → 1×  (preserve detail)
 *   complexity =  50 → 2×  (default)
 *   complexity =   0 → 3×  (merge aggressively) */
function effectiveMinPixels(base: number, complexity: number): number {
  return Math.max(1, Math.round(base * (1 + (100 - complexity) / 50)));
}

export const ImageSegmentationPage: Component = () => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  let debounceHandle: number | null = null;
  let seq = 0;
  onCleanup(() => {
    if (debounceHandle !== null) window.clearTimeout(debounceHandle);
  });

  const runSegmentation = async () => {
    const src = project.source.path;
    if (!src) {
      setError("Load an image first (Load Image page).");
      return;
    }
    const solids = project.palette.filter((p) => p.kind !== "transparent");
    if (solids.length === 0) {
      setError("Generate a palette first (Palette Selection page).");
      return;
    }
    const ui = project.segmentationUi;
    const effective = effectiveMinPixels(ui.minPixels, ui.complexity);
    const mySeq = ++seq;
    setBusy(true);
    setError(null);
    try {
      const result = await ipc.runSegmentation(
        src,
        solids.map((p) => ({ ...p })),
        effective,
        ui.aaRejection,
      );
      if (mySeq !== seq) return;
      setProject("segmentation", result);
      setProject("dirty", true);
    } catch (e: unknown) {
      if (mySeq !== seq) return;
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      if (mySeq === seq) setBusy(false);
    }
  };

  createEffect(
    on(
      () => [
        project.segmentationUi.autoUpdate,
        project.segmentationUi.complexity,
        project.segmentationUi.minPixels,
        project.segmentationUi.aaRejection,
        project.palette.length,
        project.source.path,
      ],
      ([autoUpdate, , , , paletteLen, src], prev) => {
        if (!autoUpdate || !src || !paletteLen) return;
        if (!prev) return;
        if (debounceHandle !== null) window.clearTimeout(debounceHandle);
        debounceHandle = window.setTimeout(() => {
          void runSegmentation();
        }, AUTO_UPDATE_DEBOUNCE_MS);
      },
    ),
  );

  const setLayer = (key: LayerKey, v: boolean) =>
    setProject("segmentationUi", "layers", key, v);
  const toggleLayer = (key: LayerKey) =>
    setProject("segmentationUi", "layers", key, (cur) => !cur);

  useShortcut("b", () => toggleLayer("bitmap"));
  useShortcut("s", () => toggleLayer("segments"));
  useShortcut("v", () => toggleLayer("vector"));
  useShortcut("p", () => toggleLayer("paths"));

  return (
    <div class="flex h-full min-h-0 flex-col">
      <Toolbar
        layers={project.segmentationUi.layers}
        onLayer={setLayer}
        showHeatmap={project.segmentationUi.showHeatmap}
        onHeatmap={(v) => setProject("segmentationUi", "showHeatmap", v)}
        regionCount={project.segmentation?.region_count ?? null}
        elapsedMs={project.segmentation?.elapsed_ms ?? null}
      />
      <div class="grid min-h-0 flex-1 grid-cols-[1fr_340px] gap-3 p-4">
        <SplitView
          sourcePath={project.source.path}
          width={project.source.width}
          height={project.source.height}
          palette={project.palette}
          segmentation={project.segmentation}
          showHeatmap={project.segmentationUi.showHeatmap}
          heatmapThreshold={project.segmentationUi.heatmapThreshold}
          splitPct={project.segmentationUi.splitPct}
          layers={project.segmentationUi.layers}
          onSplitChange={(p) => setProject("segmentationUi", "splitPct", p)}
        />
        <Controls
          ui={project.segmentationUi}
          setComplexity={(n) => setProject("segmentationUi", "complexity", n)}
          setMinPixels={(n) => setProject("segmentationUi", "minPixels", n)}
          setAa={(m: AaRejection) => setProject("segmentationUi", "aaRejection", m)}
          setAutoUpdate={(v) => setProject("segmentationUi", "autoUpdate", v)}
          setHeatmap={(v) => setProject("segmentationUi", "showHeatmap", v)}
          setHeatmapThreshold={(n) => setProject("segmentationUi", "heatmapThreshold", n)}
          onRun={() => void runSegmentation()}
          busy={busy()}
          error={error()}
          elapsedMs={project.segmentation?.elapsed_ms ?? null}
          regionCount={project.segmentation?.region_count ?? null}
        />
      </div>
      <Footer />
    </div>
  );
};

interface ToolbarProps {
  layers: LayerVisibility;
  onLayer: (key: LayerKey, v: boolean) => void;
  showHeatmap: boolean;
  onHeatmap: (v: boolean) => void;
  regionCount: number | null;
  elapsedMs: number | null;
}

const LAYER_BUTTONS: Array<{
  key: LayerKey;
  label: string;
  letter: string;
  Icon: Component<{ size?: number }>;
}> = [
  { key: "bitmap", label: "Bitmap", letter: "B", Icon: ImageIcon },
  { key: "segments", label: "Segmentos", letter: "S", Icon: LayersIcon },
  { key: "vector", label: "Vetor", letter: "V", Icon: Sparkles },
  { key: "paths", label: "Caminhos", letter: "P", Icon: PenTool },
];

const Toolbar: Component<ToolbarProps> = (props) => {
  return (
    <header
      class="flex items-center gap-2 border-b px-4 py-2"
      style={{ "border-color": "var(--vm-border)" }}
    >
      <h1 class="text-sm font-semibold">{t("segmentation.title")}</h1>
      <div class="mx-3 h-4 w-px" style={{ "background-color": "var(--vm-border)" }} />
      <For each={LAYER_BUTTONS}>
        {(b) => {
          const active = () => props.layers[b.key];
          return (
            <button
              type="button"
              onClick={() => props.onLayer(b.key, !active())}
              title={`Toggle ${b.label} layer (${b.letter})`}
              class="flex h-7 items-center gap-1.5 rounded px-2 text-xs transition-colors"
              classList={{ "cursor-pointer": true }}
              style={{
                "background-color": active() ? "var(--vm-surface-hover)" : "transparent",
                color: active() ? "var(--vm-text)" : "var(--vm-text-faint)",
              }}
            >
              {active() ? <Eye size={12} /> : <EyeOff size={12} />}
              <b.Icon size={12} />
              <span>{b.label}</span>
              <span
                class="rounded px-1 text-[10px] font-mono"
                style={{ "background-color": "var(--vm-surface-2)", color: "var(--vm-text-faint)" }}
              >
                {b.letter}
              </span>
            </button>
          );
        }}
      </For>
      <div class="flex-1" />
      <Show when={props.elapsedMs !== null}>
        <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
          {props.elapsedMs} ms · {props.regionCount} regions
        </span>
      </Show>
    </header>
  );
};

const Footer: Component = () => {
  const back = () => setUiStore("currentPage", "palette-selection");
  // Match Vector Magic's wizard order: Image Segmentation →
  // **Edit Segmentation** → Path Smoothing. "Continuar" agora leva à
  // edição manual; a fuga rápida ("Pular para Suavização") fica
  // como link secundário pra quem confia na segmentação automática.
  const next = () => setUiStore("currentPage", "edit-segmentation");
  const skip = () => setUiStore("currentPage", "path-smoothing");
  return (
    <footer
      class="flex items-center justify-between border-t px-6 py-3"
      style={{ "border-color": "var(--vm-border)" }}
    >
      <button
        type="button"
        onClick={back}
        class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm"
        style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
      >
        <ChevronLeft size={14} />
        Voltar
      </button>
      <div class="flex gap-2">
        <button
          type="button"
          onClick={skip}
          disabled={!project.segmentation}
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
          title="Pula a edição manual e vai direto pra Suavização"
        >
          Pular para Suavização
        </button>
        <button
          type="button"
          onClick={next}
          disabled={!project.segmentation}
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
          style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
          title="Refine manualmente com pincel, conta-gotas, balde, varinha"
        >
          <Pencil size={14} />
          Editar Segmentação
          <ChevronRight size={14} />
        </button>
      </div>
    </footer>
  );
};
