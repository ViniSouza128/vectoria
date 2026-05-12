import {
  Show,
  createEffect,
  createSignal,
  on,
  onCleanup,
  type Component,
} from "solid-js";
import { Slider } from "@kobalte/core/slider";
import { Switch as KSwitch } from "@kobalte/core/switch";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Flame,
  Loader2,
  PenTool,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-solid";
import { ipc, type RegionOverride, type SmoothingParams } from "~/lib/ipc";
import { project, setProject, type SmoothingRegionOverride } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { decodeHeatmap, countBelowThreshold } from "~/lib/heatmap";
import { Preview } from "./Preview";
import { t } from "~/i18n";

const DEBOUNCE_MS = 250;

export const PathSmoothingPage: Component = () => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [stage, setStage] = createSignal("");
  const [lowConfPixels, setLowConfPixels] = createSignal(0);

  let debounceHandle: number | null = null;
  let seq = 0;
  onCleanup(() => {
    if (debounceHandle !== null) window.clearTimeout(debounceHandle);
  });

  const runVectorize = async () => {
    const seg = project.segmentation;
    if (!seg) {
      setError("Run segmentation first.");
      return;
    }
    if (project.palette.length === 0) {
      setError("No palette — go back to Palette Selection.");
      return;
    }
    const ui = project.smoothingUi;
    const overrides = Object.entries(ui.regionOverrides);
    const mySeq = ++seq;
    setBusy(true);
    setStage("Tracing");
    setError(null);
    try {
      const solids = project.palette.filter((p) => p.kind !== "transparent");
      const defaults: SmoothingParams = {
        smoothness: ui.smoothness,
        numNodes: ui.numNodes,
        detectCorners: ui.detectCorners,
        useAa: ui.useAa,
      };
      const r = overrides.length === 0
        ? await ipc.vectorize(
            solids.map((p) => ({ ...p })),
            seg.width,
            seg.height,
            seg.rle_bytes,
            defaults.smoothness,
            defaults.numNodes,
            defaults.detectCorners,
            defaults.useAa,
          )
        : await ipc.vectorizeWithOverrides(
            solids.map((p) => ({ ...p })),
            seg.width,
            seg.height,
            seg.rle_bytes,
            defaults,
            overrides.map(([id, cfg]): RegionOverride => ({
              regionId: Number(id),
              config: cfg,
            })),
          );
      if (mySeq !== seq) return;
      setProject("vector", {
        svg: r.svg,
        anchorCount: r.anchor_count,
        pathCount: r.path_count,
        elapsedMs: r.elapsed_ms,
      });
      setProject("svg", r.svg);
      setProject("dirty", true);
    } catch (e: unknown) {
      if (mySeq !== seq) return;
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      if (mySeq === seq) {
        setBusy(false);
        setStage("");
      }
    }
  };

  createEffect(
    on(
      () => [
        project.smoothingUi.autoUpdate,
        project.smoothingUi.smoothness,
        project.smoothingUi.numNodes,
        project.smoothingUi.detectCorners,
        project.smoothingUi.useAa,
        JSON.stringify(project.smoothingUi.regionOverrides),
        project.segmentation?.region_count ?? 0,
      ],
      ([autoUpdate, , , , , , regionCount], prev) => {
        if (!autoUpdate || !regionCount) return;
        if (!prev) return;
        if (debounceHandle !== null) window.clearTimeout(debounceHandle);
        debounceHandle = window.setTimeout(() => {
          void runVectorize();
        }, DEBOUNCE_MS);
      },
    ),
  );

  createEffect(() => {
    const seg = project.segmentation;
    const t = project.smoothingUi.heatmapThreshold;
    if (!seg || !seg.heatmap_png.length || t <= 0) {
      setLowConfPixels(0);
      return;
    }
    const png = seg.heatmap_png;
    void decodeHeatmap(png).then((cached) => {
      if (project.segmentation?.heatmap_png === png) {
        setLowConfPixels(countBelowThreshold(cached, t));
      }
    });
  });

  return (
    <div class="flex h-full min-h-0 flex-col">
      <Header
        anchorCount={project.vector?.anchorCount ?? null}
        pathCount={project.vector?.pathCount ?? null}
        elapsedMs={project.vector?.elapsedMs ?? null}
      />
      <div class="grid min-h-0 flex-1 grid-cols-[1fr_320px] gap-3 p-4">
        <Preview onRegionSelected={() => {}} />
        <Controls
          busy={busy()}
          stage={stage()}
          error={error()}
          onRun={() => void runVectorize()}
          lowConfPixels={lowConfPixels()}
        />
      </div>
      <Footer />
    </div>
  );
};

const Header: Component<{
  anchorCount: number | null;
  pathCount: number | null;
  elapsedMs: number | null;
}> = (props) => (
  <header class="flex items-center gap-3 border-b px-4 py-2" style={{ "border-color": "var(--vm-border)" }}>
    <h1 class="text-sm font-semibold">{t("pathSmoothing.title")}</h1>
    <div class="flex-1" />
    <Show when={props.anchorCount !== null}>
      <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        {props.pathCount} paths · {props.anchorCount} anchors · {props.elapsedMs} ms
      </span>
    </Show>
  </header>
);

const Controls: Component<{
  busy: boolean;
  stage: string;
  error: string | null;
  onRun: () => void;
  lowConfPixels: number;
}> = (props) => {
  const ui = () => project.smoothingUi;
  const set = (k: keyof typeof project.smoothingUi, v: number | boolean) =>
    setProject("smoothingUi", k as never, v as never);

  return (
    <aside
      class="flex min-h-0 flex-col gap-4 overflow-y-auto rounded-lg border p-4"
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
        zoom: "1.3",
      }}
    >
      <Show when={ui().selectedRegionId !== null}>
        <RegionOverrideBlock regionId={ui().selectedRegionId!} />
      </Show>

      <Section title={`Suavidade (${ui().smoothness})`}>
        <SmoothSlider min={0} max={12} value={ui().smoothness} onChange={(v) => set("smoothness", v)} />
        <Hint>Maior = ajuste Bézier mais frouxo, menos âncoras.</Hint>
      </Section>
      <Section title={`Número de nós (${ui().numNodes})`}>
        <SmoothSlider min={0} max={4} value={ui().numNodes} onChange={(v) => set("numNodes", v)} />
        <Hint>Maior = preserva mais detalhe da polilinha antes do ajuste Bézier.</Hint>
      </Section>
      <Section title="Opções">
        <ToggleRow label="Detectar cantos vivos" checked={ui().detectCorners} onChange={(v) => set("detectCorners", v)} />
        <ToggleRow label="Usar engine antialiasing" checked={ui().useAa} onChange={(v) => set("useAa", v)} />
        <ToggleRow label="Atualizar automaticamente" checked={ui().autoUpdate} onChange={(v) => set("autoUpdate", v)} />
      </Section>

      <HeatmapBlock lowConfPixels={props.lowConfPixels} />

      <button
        type="button"
        onClick={props.onRun}
        disabled={props.busy || !project.segmentation}
        class="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
      >
        <Show when={props.busy} fallback={<Sparkles size={14} />}>
          <Loader2 size={14} class="animate-spin" />
        </Show>
        {props.busy ? props.stage || "Processando…" : "Atualizar agora"}
      </button>

      <Show when={project.vector}>
        {(v) => (
          <div
            class="rounded-md border px-3 py-2 text-[11px]"
            style={{
              "background-color": "var(--vm-surface-2)",
              "border-color": "var(--vm-border)",
              color: "var(--vm-text-muted)",
            }}
          >
            <span class="tabular-nums">{v().anchorCount} anchors</span>
            <span class="mx-2">·</span>
            <span class="tabular-nums">{v().pathCount} paths</span>
            <Show when={Object.keys(ui().regionOverrides).length > 0}>
              <span class="mx-2">·</span>
              <span class="tabular-nums">
                {Object.keys(ui().regionOverrides).length} overrides
              </span>
            </Show>
          </div>
        )}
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

const RegionOverrideBlock: Component<{ regionId: number }> = (props) => {
  const ui = () => project.smoothingUi;
  const current = (): SmoothingRegionOverride =>
    ui().regionOverrides[String(props.regionId)] ?? {
      smoothness: ui().smoothness,
      numNodes: ui().numNodes,
      detectCorners: ui().detectCorners,
      useAa: ui().useAa,
    };
  const setField = <K extends keyof SmoothingRegionOverride>(
    k: K,
    v: SmoothingRegionOverride[K],
  ) => {
    const next: SmoothingRegionOverride = { ...current(), [k]: v };
    setProject("smoothingUi", "regionOverrides", String(props.regionId), next);
  };
  const reset = () => {
    const id = String(props.regionId);
    setProject("smoothingUi", "regionOverrides", (cur) => {
      const next = { ...cur };
      delete next[id];
      return next;
    });
  };
  const close = () => setProject("smoothingUi", "selectedRegionId", null);
  return (
    <section
      class="flex flex-col gap-2 rounded-md border p-2"
      style={{
        "background-color": "color-mix(in srgb, var(--vm-accent) 6%, var(--vm-surface))",
        "border-color": "var(--vm-accent)",
      }}
    >
      <header class="flex items-center justify-between">
        <span class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-accent)" }}>
          Região #{props.regionId}
        </span>
        <button
          type="button"
          onClick={close}
          class="grid h-5 w-5 cursor-pointer place-items-center rounded"
          style={{ color: "var(--vm-text-muted)" }}
          title="Fechar painel por região"
        >
          <X size={11} />
        </button>
      </header>
      <Row label={`Suavidade (${current().smoothness})`}>
        <SmoothSlider min={0} max={12} value={current().smoothness} onChange={(v) => setField("smoothness", v)} />
      </Row>
      <Row label={`Número de nós (${current().numNodes})`}>
        <SmoothSlider min={0} max={4} value={current().numNodes} onChange={(v) => setField("numNodes", v)} />
      </Row>
      <ToggleRow
        label="Detectar cantos vivos"
        checked={current().detectCorners}
        onChange={(v) => setField("detectCorners", v)}
      />
      <button
        type="button"
        onClick={reset}
        disabled={!ui().regionOverrides[String(props.regionId)]}
        class="mt-1 flex h-7 cursor-pointer items-center justify-center gap-1 rounded border text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
        style={{
          "background-color": "var(--vm-surface)",
          "border-color": "var(--vm-border)",
          color: "var(--vm-text-muted)",
        }}
      >
        <RotateCcw size={11} />
        Voltar ao global
      </button>
    </section>
  );
};

const HeatmapBlock: Component<{ lowConfPixels: number }> = (props) => {
  const ui = () => project.smoothingUi;
  return (
    <Section title="Mapa de calor de confiança">
      <ToggleRow
        label="Mostrar mapa de calor"
        checked={ui().showHeatmap}
        onChange={(v) => setProject("smoothingUi", "showHeatmap", v)}
      />
      <Show when={ui().showHeatmap}>
        <div class="mt-1 flex items-center justify-between text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
          <span>Limiar de baixa confiança</span>
          <span class="tabular-nums" style={{ color: "var(--vm-text)" }}>
            {ui().heatmapThreshold}/255
          </span>
        </div>
        <SmoothSlider
          min={0}
          max={255}
          value={ui().heatmapThreshold}
          onChange={(v) => setProject("smoothingUi", "heatmapThreshold", v)}
        />
        <Show when={ui().heatmapThreshold > 0 && props.lowConfPixels > 0}>
          <div
            class="mt-1 flex items-start gap-1.5 rounded border px-2 py-1.5 text-[11px]"
            style={{
              "background-color": "color-mix(in srgb, var(--vm-warning) 12%, transparent)",
              "border-color": "var(--vm-warning)",
              color: "var(--vm-text)",
            }}
          >
            <AlertTriangle size={12} style={{ color: "var(--vm-warning)" }} />
            <span>
              <span class="tabular-nums font-medium">{props.lowConfPixels.toLocaleString()}</span>
              {" "}low-confidence pixels. Edges here may need higher smoothness.
            </span>
          </div>
        </Show>
        <Show when={ui().heatmapThreshold === 0}>
          <Hint>
            <Flame size={10} class="inline" /> Drag the slider to flag pixels below a gap value.
          </Hint>
        </Show>
      </Show>
    </Section>
  );
};

const SmoothSlider: Component<{
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}> = (props) => (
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

const Footer: Component = () => {
  const back = () => setUiStore("currentPage", "image-segmentation");
  const next = () => setUiStore("currentPage", "export-result");
  const editor = () => setUiStore("currentPage", "vector-editor");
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
        Back
      </button>
      <div class="flex gap-2">
        <button
          type="button"
          onClick={editor}
          disabled={!project.vector}
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
          title="Open in Vector Editor (Phase 4 — placeholder)"
        >
          <PenTool size={14} />
          Edit Vector
        </button>
        <button
          type="button"
          onClick={next}
          disabled={!project.vector}
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
          style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
        >
          Continue to Export
          <ChevronRight size={14} />
        </button>
      </div>
    </footer>
  );
};
