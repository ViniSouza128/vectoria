import {
  Show,
  createSignal,
  createMemo,
  onCleanup,
  onMount,
  type Component,
} from "solid-js";
import { ImagePlus, Palette, PenTool, X, ChevronLeft, ChevronRight } from "lucide-solid";
import { t } from "~/i18n";
import { setSettings, settings, persistSettings } from "~/stores/settingsStore";

/**
 * Three-screen first-run tour. Shown when
 * `settings.general.showTutorialOnNextLaunch` is true at boot —
 * dismissing (Skip / Done / Esc / X) sets it to false, persisted to
 * `%APPDATA%\Vectoria\settings.json`. The Settings → General row
 * re-arms it for the next launch.
 *
 * Rendered above every page via a fixed overlay positioned in
 * `App.tsx` — it sits outside the Router so the tour survives nav.
 */

interface Screen {
  icon: Component<{ size?: number }>;
  titleKey: string;
  bodyKey: string;
}

const SCREENS: Screen[] = [
  { icon: ImagePlus, titleKey: "tutorial.screen1Title", bodyKey: "tutorial.screen1Body" },
  { icon: Palette, titleKey: "tutorial.screen2Title", bodyKey: "tutorial.screen2Body" },
  { icon: PenTool, titleKey: "tutorial.screen3Title", bodyKey: "tutorial.screen3Body" },
];

interface Props {
  /** Whether the overlay is visible. Parent owns this so a "Replay"
   *  button somewhere else can flip it back on without unmounting. */
  open: boolean;
  onClose: () => void;
}

export const Tutorial: Component<Props> = (props) => {
  const [step, setStep] = createSignal(0);
  const total = SCREENS.length;
  const current = createMemo(() => SCREENS[step()]!);

  const dismiss = () => {
    setSettings("general", "showTutorialOnNextLaunch", false);
    void persistSettings();
    setStep(0);
    props.onClose();
  };

  const onKey = (e: KeyboardEvent) => {
    if (!props.open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      dismiss();
    } else if (e.key === "ArrowRight") {
      if (step() < total - 1) setStep(step() + 1);
      else dismiss();
    } else if (e.key === "ArrowLeft" && step() > 0) {
      setStep(step() - 1);
    }
  };

  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => window.removeEventListener("keydown", onKey));

  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-[100] grid place-items-center"
        style={{ "background-color": "rgba(0, 0, 0, 0.55)", "backdrop-filter": "blur(6px)" }}
      >
        <div
          class="relative flex w-[520px] max-w-[90vw] flex-col items-center gap-5 rounded-xl border p-8 shadow-2xl"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            "box-shadow": "var(--vm-shadow)",
          }}
        >
          <button
            type="button"
            onClick={dismiss}
            title={t("tutorial.skip")}
            class="absolute right-3 top-3 grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors"
            style={{ color: "var(--vm-text-faint)" }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
          >
            <X size={14} />
          </button>

          <div
            class="grid h-20 w-20 place-items-center rounded-2xl"
            style={{
              "background-color": "color-mix(in srgb, var(--vm-accent) 18%, transparent)",
              color: "var(--vm-accent)",
            }}
          >
            {(() => {
              const Icon = current().icon;
              return <Icon size={42} />;
            })()}
          </div>

          <div class="flex flex-col items-center gap-2 text-center">
            <h2 class="text-lg font-semibold" style={{ color: "var(--vm-text)" }}>
              {t(current().titleKey)}
            </h2>
            <p class="max-w-[400px] text-sm leading-relaxed" style={{ color: "var(--vm-text-muted)" }}>
              {t(current().bodyKey)}
            </p>
          </div>

          <Dots active={step()} total={total} onPick={setStep} />

          <div class="flex w-full items-center justify-between gap-2">
            <button
              type="button"
              onClick={dismiss}
              class="h-8 cursor-pointer rounded border px-3 text-xs"
              style={{ "background-color": "transparent", "border-color": "var(--vm-border)", color: "var(--vm-text-muted)" }}
            >
              {t("tutorial.skip")}
            </button>
            <span class="text-[11px] tabular-nums" style={{ color: "var(--vm-text-faint)" }}>
              {t("tutorial.progress", { current: step() + 1, total })}
            </span>
            <Show
              when={step() < total - 1}
              fallback={
                <button
                  type="button"
                  onClick={dismiss}
                  class="flex h-8 cursor-pointer items-center gap-1.5 rounded px-3 text-xs font-medium"
                  style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
                >
                  {t("tutorial.done")}
                  <ChevronRight size={12} />
                </button>
              }
            >
              <button
                type="button"
                onClick={() => setStep(step() + 1)}
                class="flex h-8 cursor-pointer items-center gap-1.5 rounded px-3 text-xs font-medium"
                style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
              >
                {t("tutorial.next")}
                <ChevronRight size={12} />
              </button>
            </Show>
          </div>
          <Show when={step() > 0}>
            <button
              type="button"
              onClick={() => setStep(step() - 1)}
              class="absolute left-3 bottom-3 grid h-6 w-6 cursor-pointer place-items-center rounded"
              style={{ color: "var(--vm-text-faint)" }}
              title={t("common.back")}
            >
              <ChevronLeft size={14} />
            </button>
          </Show>
        </div>
      </div>
    </Show>
  );
};

const Dots: Component<{ active: number; total: number; onPick: (i: number) => void }> = (props) => {
  const items = () => Array.from({ length: props.total }, (_, i) => i);
  return (
    <div class="flex gap-1.5">
      {items().map((i) => (
        <button
          type="button"
          onClick={() => props.onPick(i)}
          class="h-1.5 w-6 cursor-pointer rounded-full transition-colors"
          style={{
            "background-color":
              i === props.active ? "var(--vm-accent)" : "var(--vm-surface-2)",
          }}
        />
      ))}
    </div>
  );
};

/** Convenience used by `App.tsx`: should the tutorial be shown on
 *  this boot? Reads from the (already-loaded) settings store. */
export function shouldShowTutorial(): boolean {
  return settings.general.showTutorialOnNextLaunch !== false;
}
