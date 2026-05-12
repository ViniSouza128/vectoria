import {
  Show,
  For,
  createSignal,
  createEffect,
  on,
  onCleanup,
  type Component,
} from "solid-js";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Slider } from "@kobalte/core/slider";
import { Switch as KSwitch } from "@kobalte/core/switch";
import { ToggleGroup } from "@kobalte/core/toggle-group";
import {
  ChevronLeft,
  ChevronRight,
  Wand2,
  RotateCcw,
  SplitSquareHorizontal,
  Upload,
  Loader2,
  Pipette,
} from "lucide-solid";
import { ipc, type Sensitivity } from "~/lib/ipc";
import { eyedropper, setEyedropperAdd, setEyedropperOff } from "~/stores/eyedropperStore";
import { sampleImagePixel } from "~/lib/pixelSampler";
import { project, setProject, type PaletteMode } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { BitmapCanvas } from "~/components/Canvas/BitmapCanvas";
import { Swatches } from "./Swatches";
import { makeSolid, withTransparent } from "~/lib/paletteHelpers";
import { t } from "~/i18n";

const AUTO_UPDATE_DEBOUNCE_MS = 250;

export const PaletteSelectionPage: Component = () => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [stage, setStage] = createSignal<string>("");

  let debounceHandle: number | null = null;
  let requestSeq = 0;
  onCleanup(() => {
    if (debounceHandle !== null) window.clearTimeout(debounceHandle);
  });

  const runQuantize = async () => {
    const src = project.source.path;
    if (!src) {
      setError("Load an image first (Load Image page).");
      return;
    }
    const k = project.paletteUi.k;
    const locked = project.palette.filter((p) => p.locked);
    if (locked.length > k) {
      setError(`Cannot fit ${locked.length} locked colours in k=${k}.`);
      return;
    }
    const sensitivity = project.paletteUi.sensitivity as Sensitivity;
    const seq = ++requestSeq;
    setBusy(true);
    setStage("Quantising…");
    setError(null);
    try {
      const result = await ipc.quantizePalette(src, k, locked, sensitivity);
      if (seq !== requestSeq) return;
      setProject("palette", withTransparent(result));
      setProject("dirty", true);
    } catch (e: unknown) {
      if (seq !== requestSeq) return;
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      if (seq === requestSeq) {
        setBusy(false);
        setStage("");
      }
    }
  };

  const runAutoDetect = async () => {
    const src = project.source.path;
    if (!src) {
      setError("Load an image first.");
      return;
    }
    setBusy(true);
    setStage("Detecting optimal k…");
    setError(null);
    try {
      const k = await ipc.autoDetectK(src);
      setProject("paletteUi", "k", k);
      await runQuantize();
    } catch (e: unknown) {
      setError((e as { message?: string })?.message ?? String(e));
      setBusy(false);
      setStage("");
    }
  };

  createEffect(
    on(
      () => [
        project.paletteUi.autoUpdate,
        project.paletteUi.k,
        project.paletteUi.sensitivity,
        project.palette.map((p) => (p.locked ? p.lab.join(",") : "")).join("|"),
        project.source.path,
      ],
      ([autoUpdate, , , , src], prev) => {
        if (!autoUpdate || !src) return;
        if (!prev) return;
        if (debounceHandle !== null) window.clearTimeout(debounceHandle);
        debounceHandle = window.setTimeout(() => {
          void runQuantize();
        }, AUTO_UPDATE_DEBOUNCE_MS);
      },
    ),
  );

  const onSelect = (i: number | null) => setProject("paletteUi", "selectedIndex", i);
  const onReplaceRgb = (i: number, rgb: [number, number, number]) => {
    // Swap o RGB do swatch sem mexer em `kind` / `locked` / `lab`.
    // `lab` ficará dessincronizado até o próximo Re-quantizar — é o
    // mesmo trade-off de DECISIONS 048 (manter clique simples > exigir
    // round-trip de IPC pra recalcular Lab on the fly).
    setProject("palette", i, "rgb", rgb);
  };
  const onRemove = (i: number) => {
    const entry = project.palette[i];
    if (!entry) return;
    // Antes bloqueávamos remoção do transparente e do último sólido —
    // o usuário pediu pra liberar ambos. Para mantermos o slot sentinela
    // do "apagar com transparente", `withTransparent` recria ele na
    // próxima re-quantização; remover aqui só esconde temporariamente.
    const arr = project.palette.filter((_, idx) => idx !== i);
    setProject("palette", arr);
    if (entry.kind !== "transparent") {
      setProject("paletteUi", "k", Math.max(1, project.paletteUi.k - 1));
    }
    if (project.paletteUi.selectedIndex === i) {
      setProject("paletteUi", "selectedIndex", null);
    } else if (project.paletteUi.selectedIndex != null && project.paletteUi.selectedIndex > i) {
      setProject("paletteUi", "selectedIndex", project.paletteUi.selectedIndex - 1);
    }
  };
  const onAddColor = (rgb: [number, number, number], name: string | null) => {
    const solidCount = project.palette.filter((p) => p.kind !== "transparent").length;
    if (solidCount >= 32) return;
    const entry = makeSolid(rgb, name);
    // Insert just before the transparent sentinel so it stays trailing.
    const idx = project.palette.findIndex((p) => p.kind === "transparent");
    setProject("palette", (cur) => {
      const next = [...cur];
      if (idx >= 0) next.splice(idx, 0, entry);
      else next.push(entry);
      return next;
    });
    setProject("paletteUi", "k", solidCount + 1);
    const newIndex = idx >= 0 ? idx : project.palette.length - 1;
    setProject("paletteUi", "selectedIndex", newIndex);
  };

  const onRevert = () => {
    setProject("palette", []);
    setProject("paletteUi", {
      mode: "flexible",
      k: 8,
      sensitivity: "medium",
      antiAliasEngine: true,
      autoUpdate: false,
      selectedIndex: null,
    });
    setError(null);
  };

  return (
    <div class="flex h-full min-h-0 flex-col">
      <Header
        mode={project.paletteUi.mode}
        onMode={(m) => setProject("paletteUi", "mode", m)}
      />
      <div class="grid min-h-0 flex-1 grid-cols-[1fr_360px] gap-4 p-6 pt-4">
        <Preview onAddColor={onAddColor} onReplaceRgb={onReplaceRgb} />
        <ControlsPanel
          busy={busy()}
          stage={stage()}
          error={error()}
          onQuantize={() => void runQuantize()}
          onAutoDetect={() => void runAutoDetect()}
          onSelect={onSelect}
          onReplaceRgb={onReplaceRgb}
          onRemove={onRemove}
          onAddColor={onAddColor}
          onRevert={onRevert}
        />
      </div>
      <Footer />
    </div>
  );
};

const Header: Component<{ mode: PaletteMode; onMode: (m: PaletteMode) => void }> = (props) => {
  return (
    <header
      class="flex items-center gap-4 border-b px-6 py-4"
      style={{ "border-color": "var(--vm-border)" }}
    >
      <div class="flex flex-col">
        <h1 class="text-lg font-semibold">{t("palette.title")}</h1>
        <p class="text-xs" style={{ color: "var(--vm-text-muted)" }}>
          {t("palette.subtitle")}
        </p>
      </div>
      <div class="flex-1" />
      <ToggleGroup
        value={props.mode}
        onChange={(v) => {
          if (v) props.onMode(v as PaletteMode);
        }}
        multiple={false}
        class="flex rounded-md border p-0.5"
        style={{
          "background-color": "var(--vm-surface)",
          "border-color": "var(--vm-border)",
        }}
      >
        <ModeItem value="pick" label={t("palette.pickColors")} />
        <ModeItem value="flexible" label={t("palette.flexibleColors")} />
      </ToggleGroup>
    </header>
  );
};

const ModeItem: Component<{ value: PaletteMode; label: string }> = (props) => {
  return (
    <ToggleGroup.Item
      value={props.value}
      class="cursor-pointer rounded px-3 py-1 text-xs font-medium transition-colors"
      style={{ color: "var(--vm-text-muted)" }}
    >
      {props.label}
    </ToggleGroup.Item>
  );
};

const Preview: Component<{
  onAddColor: (rgb: [number, number, number], name: string | null) => void;
  onReplaceRgb: (i: number, rgb: [number, number, number]) => void;
}> = (props) => {
  const src = () => (project.source.path ? convertFileSrc(project.source.path) : null);

  // Captura cliques quando o eyedropper está ativo. O wrapper aqui
  // pega o evento na fase de bubbling depois do BitmapCanvas, então
  // precisamos amostrar via natural pixel — BitmapCanvas usa um
  // `<img>` com transform CSS, e o helper `sampleImagePixel` lê do
  // canvas off-screen sincronizado pelo asset protocol.
  const onCanvasClick = async (e: MouseEvent) => {
    const ed = eyedropper();
    if (ed.mode === "off") return;
    const url = src();
    if (!url) return;
    const target = e.currentTarget as HTMLElement;
    const W = project.source.width || 1;
    const H = project.source.height || 1;
    // Usa o bounding rect da própria <img> renderizada — já leva em
    // conta translate+scale CSS, borda do wrapper, padding, etc. A
    // versão anterior subtraía só o translate sem considerar offsets
    // do wrapper, então o conta-gotas sempre amostrava ~no canto
    // superior-esquerdo da fonte (que costuma ser branco).
    const img = target.querySelector("img") as HTMLImageElement | null;
    let ix: number;
    let iy: number;
    if (img) {
      const r = img.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        return;
      ix = Math.floor(((e.clientX - r.left) / r.width) * (img.naturalWidth || W));
      iy = Math.floor(((e.clientY - r.top) / r.height) * (img.naturalHeight || H));
    } else {
      const rect = target.getBoundingClientRect();
      ix = Math.floor(((e.clientX - rect.left) / rect.width) * W);
      iy = Math.floor(((e.clientY - rect.top) / rect.height) * H);
    }
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
    const rgb = await sampleImagePixel(url, ix, iy);
    if (!rgb) return;
    if (ed.mode === "add") {
      props.onAddColor(rgb, null);
    } else if (ed.mode === "replace" && ed.replaceIndex != null) {
      props.onReplaceRgb(ed.replaceIndex, rgb);
      // Não desligar — o user quer poder clicar várias vezes pra
      // refinar a mesma cor, ou trocar de alvo clicando em outro
      // swatch. O conta-gotas só sai pelo botão.
    }
  };

  return (
    <div
      class="min-h-0 overflow-hidden rounded-lg border"
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
        cursor: eyedropper().mode === "off" ? "default" : "crosshair",
      }}
      onClick={onCanvasClick}
    >
      <Show
        when={src()}
        fallback={
          <div
            class="grid h-full place-items-center text-sm"
            style={{ color: "var(--vm-text-faint)" }}
          >
            {t("palette.loadFirst")}
          </div>
        }
      >
        {(s) => (
          <BitmapCanvas
            src={s()}
            width={project.source.width}
            height={project.source.height}
            palette={project.palette}
          />
        )}
      </Show>
    </div>
  );
};

interface ControlsProps {
  busy: boolean;
  stage: string;
  error: string | null;
  onQuantize: () => void;
  onAutoDetect: () => void;
  onSelect: (i: number | null) => void;
  onReplaceRgb: (i: number, rgb: [number, number, number]) => void;
  onRemove: (i: number) => void;
  onAddColor: (rgb: [number, number, number], name: string | null) => void;
  onRevert: () => void;
}

const SENSITIVITY_VALUES: Array<{ value: Sensitivity; label: string }> = [
  { value: "low", label: "Baixa" },
  { value: "medium", label: "Média" },
  { value: "high", label: "Alta" },
];

const ControlsPanel: Component<ControlsProps> = (props) => {
  return (
    <aside
      class="flex min-h-0 flex-col gap-4 overflow-y-auto rounded-lg border p-4"
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
        zoom: "1.3",
      }}
    >
      <Section title="Número de cores">
        <Slider
          minValue={1}
          maxValue={32}
          step={1}
          value={[project.paletteUi.k]}
          onChange={(v) => setProject("paletteUi", "k", v[0] ?? 1)}
          class="relative flex select-none touch-none items-center"
        >
          <Slider.Track
            class="relative h-1.5 grow rounded-full"
            style={{ "background-color": "var(--vm-surface-hover)" }}
          >
            <Slider.Fill
              class="absolute h-full rounded-full"
              style={{ "background-color": "var(--vm-accent)" }}
            />
            <Slider.Thumb
              class="absolute -top-1.5 block h-4 w-4 rounded-full border-2 outline-none"
              style={{
                "background-color": "var(--vm-surface)",
                "border-color": "var(--vm-accent)",
              }}
            >
              <Slider.Input />
            </Slider.Thumb>
          </Slider.Track>
        </Slider>
        <div class="mt-2 flex items-center justify-between">
          <span class="text-xs tabular-nums" style={{ color: "var(--vm-text-muted)" }}>
            k = {project.paletteUi.k}
          </span>
          <button
            type="button"
            onClick={props.onAutoDetect}
            disabled={props.busy}
            class="flex h-7 items-center gap-1 rounded px-2 text-xs transition-colors disabled:opacity-50"
            style={{
              "background-color": "transparent",
              color: "var(--vm-accent)",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
          >
            <Wand2 size={12} />
            Detectar quantidade ideal
          </button>
        </div>
      </Section>

      <Section title="Sensibilidade de cor">
        <ToggleGroup
          value={project.paletteUi.sensitivity}
          onChange={(v) => {
            if (v) setProject("paletteUi", "sensitivity", v as Sensitivity);
          }}
          multiple={false}
          class="flex w-full rounded-md border p-0.5"
          style={{
            "background-color": "var(--vm-surface-2)",
            "border-color": "var(--vm-border)",
          }}
        >
          <For each={SENSITIVITY_VALUES}>
            {(s) => (
              <ToggleGroup.Item
                value={s.value}
                class="flex-1 cursor-pointer rounded px-2 py-1 text-xs transition-colors"
                style={{ color: "var(--vm-text-muted)" }}
              >
                {s.label}
              </ToggleGroup.Item>
            )}
          </For>
        </ToggleGroup>
        <p class="mt-1 text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
          Alta = preserva cores raras; Baixa = favorece as dominantes.
        </p>
      </Section>

      <Section title="Engine">
        <ToggleRow
          label="Usar engine antialiasing"
          checked={project.paletteUi.antiAliasEngine}
          onChange={(v) => setProject("paletteUi", "antiAliasEngine", v)}
        />
        <ToggleRow
          label="Atualizar paleta automaticamente"
          checked={project.paletteUi.autoUpdate}
          onChange={(v) => setProject("paletteUi", "autoUpdate", v)}
        />
      </Section>

      <Section title={`Paleta (${project.palette.length}/32)`}>
        <Show
          when={project.palette.length > 0}
          fallback={
            <div
              class="grid h-20 place-items-center rounded-md border border-dashed text-center text-xs"
              style={{
                "border-color": "var(--vm-border)",
                color: "var(--vm-text-faint)",
              }}
            >
              Sem paleta — clique em <span class="px-1 font-semibold">Gerar</span> ou ative Atualizar automaticamente.
            </div>
          }
        >
          <Swatches
            palette={project.palette}
            selectedIndex={project.paletteUi.selectedIndex}
            onSelect={props.onSelect}
            onReplaceRgb={props.onReplaceRgb}
            onRemove={props.onRemove}
            onAddColor={props.onAddColor}
            canAdd={true}
          />
        </Show>
      </Section>

      <Section title="Conta-gotas">
        <button
          type="button"
          onClick={() => setEyedropperAdd()}
          class="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border text-xs"
          style={{
            "background-color":
              eyedropper().mode === "add" ? "var(--vm-warning)" : "var(--vm-surface)",
            "border-color":
              eyedropper().mode === "add" ? "var(--vm-warning)" : "var(--vm-border)",
            color: eyedropper().mode === "add" ? "var(--vm-accent-fg)" : "var(--vm-text)",
          }}
          title="Quando ligado, cada clique no desenho adiciona uma cor nova à paleta"
        >
          <Pipette size={12} />
          {eyedropper().mode === "add"
            ? "Conta-gotas ATIVO — clique no desenho"
            : "Conta-gotas (somar à paleta)"}
        </button>
        <Show when={eyedropper().mode === "replace"}>
          <button
            type="button"
            onClick={() => setEyedropperOff()}
            class="mt-1 flex h-7 cursor-pointer items-center justify-center gap-1 rounded border text-[11px]"
            style={{
              "background-color": "var(--vm-warning)",
              "border-color": "var(--vm-warning)",
              color: "var(--vm-accent-fg)",
            }}
            title="Cancelar o pescar do desenho"
          >
            Cancelar pescar do swatch #{(eyedropper().replaceIndex ?? -1) + 1}
          </button>
        </Show>
      </Section>

      <Section title="Ações">
        <div class="flex flex-col gap-2">
          <PrimaryButton onClick={props.onQuantize} busy={props.busy} label="Gerar / Re-quantizar" />
          <SecondaryButton
            onClick={() => {}}
            label="Comparar"
            Icon={SplitSquareHorizontal}
            disabled
            title="A comparação precisa de uma renderização quantizada — futura"
          />
          <SecondaryButton onClick={props.onRevert} label="Reverter" Icon={RotateCcw} />
          <SecondaryButton
            onClick={() => {}}
            label="Importar paleta…"
            Icon={Upload}
            disabled
            title="Palette import (.ase, .gpl, .pal, .csv, .aco) — Phase 1.1 follow-up"
          />
        </div>
      </Section>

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
      <Show when={props.busy && props.stage}>
        <div
          class="flex items-center gap-2 text-xs"
          style={{ color: "var(--vm-text-muted)" }}
        >
          <Loader2 size={12} class="animate-spin" />
          {props.stage}
        </div>
      </Show>
    </aside>
  );
};

const Section: Component<{ title: string; children: any }> = (props) => {
  return (
    <section class="flex flex-col gap-2">
      <h3 class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text-muted)" }}>
        {props.title}
      </h3>
      {props.children}
    </section>
  );
};

const ToggleRow: Component<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = (
  props,
) => {
  return (
    <KSwitch
      checked={props.checked}
      onChange={props.onChange}
      class="flex cursor-pointer items-center justify-between"
    >
      <KSwitch.Label class="text-xs">{props.label}</KSwitch.Label>
      <KSwitch.Input class="sr-only" />
      <KSwitch.Control
        class="relative inline-block h-4 w-7 rounded-full transition-colors"
        style={{
          "background-color": props.checked ? "var(--vm-accent)" : "var(--vm-border-strong)",
        }}
      >
        <KSwitch.Thumb
          class="block h-3 w-3 translate-x-0.5 translate-y-0.5 rounded-full transition-transform"
          style={{
            "background-color": "white",
            transform: props.checked ? "translate(14px, 2px)" : "translate(2px, 2px)",
          }}
        />
      </KSwitch.Control>
    </KSwitch>
  );
};

const PrimaryButton: Component<{ onClick: () => void; busy: boolean; label: string }> = (props) => {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.busy}
      class="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
      style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
      onMouseEnter={(e) => {
        if (!props.busy) e.currentTarget.style.backgroundColor = "var(--vm-accent-hover)";
      }}
      onMouseLeave={(e) => {
        if (!props.busy) e.currentTarget.style.backgroundColor = "var(--vm-accent)";
      }}
    >
      <Show when={props.busy} fallback={<Wand2 size={14} />}>
        <Loader2 size={14} class="animate-spin" />
      </Show>
      {props.label}
    </button>
  );
};

const SecondaryButton: Component<{
  onClick: () => void;
  label: string;
  Icon: Component<{ size?: number }>;
  disabled?: boolean;
  title?: string;
}> = (props) => {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      class="flex h-8 items-center justify-center gap-2 rounded-md border text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
      classList={{ "cursor-pointer": !props.disabled }}
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
        color: "var(--vm-text)",
      }}
      onMouseEnter={(e) => {
        if (!props.disabled) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
      }}
      onMouseLeave={(e) => {
        if (!props.disabled) e.currentTarget.style.backgroundColor = "var(--vm-surface)";
      }}
    >
      <props.Icon size={12} />
      {props.label}
    </button>
  );
};

const Footer: Component = () => {
  const back = () => setUiStore("currentPage", "wizard-mode");
  const next = () => setUiStore("currentPage", "image-segmentation");
  return (
    <footer
      class="flex items-center justify-between border-t px-6 py-3"
      style={{ "border-color": "var(--vm-border)" }}
    >
      <button
        type="button"
        onClick={back}
        class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm"
        style={{
          "background-color": "var(--vm-surface)",
          "border-color": "var(--vm-border)",
        }}
      >
        <ChevronLeft size={14} />
        Back
      </button>
      <button
        type="button"
        onClick={next}
        disabled={project.palette.length === 0}
        class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
        style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
      >
        Continue
        <ChevronRight size={14} />
      </button>
    </footer>
  );
};
