import { For, type Component } from "solid-js";
import { RadioGroup } from "@kobalte/core/radio-group";
import { Sparkles, Sliders, Wrench, ChevronRight, ChevronLeft } from "lucide-solid";
import { project, setProject, type WizardMode } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { t } from "~/i18n";

interface ModeCard {
  value: WizardMode;
  titleKey: string;
  hintKey: string;
  Icon: Component<{ size?: number }>;
}

const MODES: ModeCard[] = [
  { value: "auto", titleKey: "wizard.fullyAuto", hintKey: "wizard.fullyAutoDesc", Icon: Sparkles },
  { value: "basic", titleKey: "wizard.basic", hintKey: "wizard.basicDesc", Icon: Sliders },
  { value: "advanced", titleKey: "wizard.advanced", hintKey: "wizard.advancedDesc", Icon: Wrench },
];

export const WizardModePage: Component = () => {
  const next = () => setUiStore("currentPage", "palette-selection");
  const back = () => setUiStore("currentPage", "load-image");

  return (
    <div class="flex h-full flex-col gap-6 p-8">
      <header class="flex flex-col gap-1">
        <h1 class="text-xl font-semibold">{t("wizard.title")}</h1>
        <p class="text-sm" style={{ color: "var(--vm-text-muted)" }}>
          {t("wizard.subtitle")}
        </p>
      </header>

      <RadioGroup
        value={project.wizardMode}
        onChange={(v) => setProject("wizardMode", v as WizardMode)}
        class="grid grid-cols-3 gap-4"
      >
        <For each={MODES}>{(m) => <ModeRadio mode={m} active={project.wizardMode === m.value} />}</For>
      </RadioGroup>

      <div class="flex-1" />

      <footer class="flex items-center justify-between">
        <button
          type="button"
          onClick={back}
          class="flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm transition-colors"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            color: "var(--vm-text)",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface)")}
        >
          <ChevronLeft size={14} />
          {t("common.back")}
        </button>
        <button
          type="button"
          onClick={next}
          class="flex h-9 items-center gap-1.5 rounded-md px-4 text-sm font-medium transition-colors"
          style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-accent-hover)")}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-accent)")}
        >
          {t("wizard.continue")}
          <ChevronRight size={14} />
        </button>
      </footer>
    </div>
  );
};

const ModeRadio: Component<{ mode: ModeCard; active: boolean }> = (props) => {
  return (
    <RadioGroup.Item value={props.mode.value} class="block cursor-pointer">
      <RadioGroup.ItemInput class="sr-only" />
      <RadioGroup.ItemControl
        class="flex h-full flex-col gap-3 rounded-xl border p-5 transition-colors"
        style={{
          "background-color": props.active
            ? "color-mix(in srgb, var(--vm-accent) 8%, var(--vm-surface))"
            : "var(--vm-surface)",
          "border-color": props.active ? "var(--vm-accent)" : "var(--vm-border)",
          "box-shadow": props.active ? "var(--vm-shadow)" : "none",
        }}
      >
        <div
          class="flex h-9 w-9 items-center justify-center rounded-md"
          style={{
            "background-color": props.active ? "var(--vm-accent)" : "var(--vm-surface-2)",
            color: props.active ? "var(--vm-accent-fg)" : "var(--vm-text-muted)",
          }}
        >
          <props.mode.Icon size={18} />
        </div>
        <RadioGroup.ItemLabel class="text-sm font-semibold">{t(props.mode.titleKey)}</RadioGroup.ItemLabel>
        <p class="text-xs leading-relaxed" style={{ color: "var(--vm-text-muted)" }}>
          {t(props.mode.hintKey)}
        </p>
        <div class="flex-1" />
        <RadioGroup.ItemIndicator
          class="text-[11px] font-medium uppercase tracking-wider"
          style={{ color: "var(--vm-accent)" }}
        >
          {t("wizard.selected")}
        </RadioGroup.ItemIndicator>
      </RadioGroup.ItemControl>
    </RadioGroup.Item>
  );
};
