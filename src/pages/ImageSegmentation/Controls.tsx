import { Show, For, type Component } from "solid-js";
import { Slider } from "@kobalte/core/slider";
import { RadioGroup } from "@kobalte/core/radio-group";
import { Switch as KSwitch } from "@kobalte/core/switch";
import { Wand2, Loader2, Flame } from "lucide-solid";
import type { AaRejection } from "~/lib/ipc";
import type { SegmentationUiState } from "~/stores/projectStore";

export interface ControlsProps {
  ui: SegmentationUiState;
  setComplexity: (n: number) => void;
  setMinPixels: (n: number) => void;
  setAa: (m: AaRejection) => void;
  setAutoUpdate: (v: boolean) => void;
  setHeatmap: (v: boolean) => void;
  setHeatmapThreshold: (n: number) => void;
  onRun: () => void;
  busy: boolean;
  error: string | null;
  elapsedMs: number | null;
  regionCount: number | null;
}

const AA_VALUES: Array<{ value: AaRejection; label: string; hint: string }> = [
  { value: "none", label: "Nenhuma", hint: "Mantém toda região" },
  { value: "moderate", label: "Moderada", hint: "Descarta regiões abaixo do mínimo na borda de outras" },
  { value: "aggressive", label: "Agressiva", hint: "Descarta toda região abaixo de 2× o mínimo de pixels" },
];

export const Controls: Component<ControlsProps> = (props) => {
  return (
    <aside
      class="flex min-h-0 flex-col gap-4 overflow-y-auto rounded-lg border p-4"
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
        zoom: "1.3",
      }}
    >
      <Section title="Complexidade">
        <Slider
          minValue={0}
          maxValue={100}
          step={1}
          value={[props.ui.complexity]}
          onChange={(v) => props.setComplexity(v[0] ?? 50)}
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
        <div class="mt-1 flex items-center justify-between text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
          <span>Menos (junta mais)</span>
          <span class="tabular-nums" style={{ color: "var(--vm-text-muted)" }}>
            {props.ui.complexity}
          </span>
          <span>Mais (preserva detalhe)</span>
        </div>
      </Section>

      <Section title="Mínimo de pixels por região">
        <Slider
          minValue={1}
          maxValue={50}
          step={1}
          value={[props.ui.minPixels]}
          onChange={(v) => props.setMinPixels(v[0] ?? 8)}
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
        <div class="mt-1 text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
          Limite base (padrão 8). Combinado com Complexidade pra definir o corte efetivo.
        </div>
      </Section>

      <Section title="Rejeição de antialiasing">
        <RadioGroup
          value={props.ui.aaRejection}
          onChange={(v) => props.setAa(v as AaRejection)}
          class="flex flex-col gap-1.5"
        >
          <For each={AA_VALUES}>
            {(opt) => (
              <RadioGroup.Item value={opt.value} class="flex cursor-pointer items-start gap-2">
                <RadioGroup.ItemInput class="sr-only" />
                <RadioGroup.ItemControl
                  class="mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border"
                  style={{
                    "border-color":
                      props.ui.aaRejection === opt.value ? "var(--vm-accent)" : "var(--vm-border-strong)",
                  }}
                >
                  <RadioGroup.ItemIndicator
                    class="block h-1.5 w-1.5 rounded-full"
                    style={{ "background-color": "var(--vm-accent)" }}
                  />
                </RadioGroup.ItemControl>
                <div class="flex min-w-0 flex-col">
                  <RadioGroup.ItemLabel class="text-xs font-medium">{opt.label}</RadioGroup.ItemLabel>
                  <span class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
                    {opt.hint}
                  </span>
                </div>
              </RadioGroup.Item>
            )}
          </For>
        </RadioGroup>
      </Section>

      <Section title="Visualização">
        <ToggleRow
          label="Atualizar automaticamente"
          checked={props.ui.autoUpdate}
          onChange={props.setAutoUpdate}
        />
        <ToggleRow
          label="Mapa de calor de confiança"
          checked={props.ui.showHeatmap}
          onChange={props.setHeatmap}
          icon={Flame}
        />
        <Show when={props.ui.showHeatmap}>
          <div class="mt-1 flex items-center justify-between text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
            <span>Limiar de baixa confiança</span>
            <span class="tabular-nums" style={{ color: "var(--vm-text)" }}>
              {props.ui.heatmapThreshold}/255
            </span>
          </div>
          <Slider
            minValue={0}
            maxValue={255}
            step={1}
            value={[props.ui.heatmapThreshold]}
            onChange={(v) => props.setHeatmapThreshold(v[0] ?? 0)}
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
        </Show>
      </Section>

      <button
        type="button"
        onClick={props.onRun}
        disabled={props.busy}
        class="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
      >
        <Show when={props.busy} fallback={<Wand2 size={14} />}>
          <Loader2 size={14} class="animate-spin" />
        </Show>
        Executar segmentação
      </button>

      <Show when={props.elapsedMs !== null}>
        <div class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
          Última execução: <span class="tabular-nums">{props.elapsedMs} ms</span>
          <Show when={props.regionCount !== null}>
            {` · ${props.regionCount} regiões`}
          </Show>
        </div>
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

const ToggleRow: Component<{
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: Component<{ size?: number }>;
}> = (props) => {
  return (
    <KSwitch
      checked={props.checked}
      onChange={props.onChange}
      class="flex cursor-pointer items-center justify-between"
    >
      <div class="flex items-center gap-1.5">
        {props.icon ? <props.icon size={12} /> : null}
        <KSwitch.Label class="text-xs">{props.label}</KSwitch.Label>
      </div>
      <KSwitch.Input class="sr-only" />
      <KSwitch.Control
        class="relative inline-block h-4 w-7 rounded-full transition-colors"
        style={{ "background-color": props.checked ? "var(--vm-accent)" : "var(--vm-border-strong)" }}
      >
        <KSwitch.Thumb
          class="block h-3 w-3 rounded-full transition-transform"
          style={{
            "background-color": "white",
            transform: props.checked ? "translate(14px, 2px)" : "translate(2px, 2px)",
          }}
        />
      </KSwitch.Control>
    </KSwitch>
  );
};
