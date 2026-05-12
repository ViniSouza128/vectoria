import { type Component, For } from "solid-js";
import { settings, setSettings, persistSettings, type DpiOverride, type ThemePref } from "~/stores/settingsStore";
import { setUiStore } from "~/stores/uiStore";
import { applyTheme } from "~/theme/applyTheme";
import { t } from "~/i18n";
import { ipc } from "~/lib/ipc";
import { Section, Row, Toggle, Select } from "./widgets";

const DPI_FACTORS: Record<DpiOverride, number> = {
  auto: 1,
  "100": 1,
  "125": 1.25,
  "150": 1.5,
  "175": 1.75,
  "200": 2,
  "300": 3,
};

/**
 * Theme + accent + DPI + Mica. The theme picker writes through to
 * `uiStore.theme` + `applyTheme()` so the change is instant; the
 * persisted-on-disk record lives on `settings.appearance.theme` so a
 * reload still picks it up.
 */
export const AppearanceTab: Component = () => {
  const update = <K extends keyof typeof settings.appearance>(key: K, value: (typeof settings.appearance)[K]) => {
    setSettings("appearance", key, value);
    void persistSettings();
  };
  const onTheme = (t: ThemePref) => {
    update("theme", t);
    setUiStore("theme", t);
    applyTheme(t);
  };
  const onDpi = (v: DpiOverride) => {
    update("dpiOverride", v);
    const f = DPI_FACTORS[v] ?? 1;
    document.documentElement.style.zoom = f === 1 ? "" : String(f);
  };
  const onFollowWin11 = async (v: boolean) => {
    update("followWin11Accent", v);
    if (v) {
      try {
        const hex = await ipc.getWin11Accent();
        if (hex) document.documentElement.style.setProperty("--vm-accent", hex);
      } catch {
        /* outside Tauri shell — keep the CSS default. */
      }
    } else if (settings.appearance.customAccent) {
      document.documentElement.style.setProperty("--vm-accent", settings.appearance.customAccent);
    }
  };
  const themeOptions = (): { value: ThemePref; label: string }[] => [
    { value: "light", label: t("settings.appearance.themeLight") },
    { value: "dark", label: t("settings.appearance.themeDark") },
    { value: "auto", label: t("settings.appearance.themeAuto") },
  ];
  return (
    <>
      <Section title={t("settings.appearance.theme")}>
        <Row label={t("settings.appearance.themeMode")}>
          <ThemePicker value={settings.appearance.theme} onChange={onTheme} options={themeOptions()} />
        </Row>
      </Section>
      <Section title={t("settings.appearance.accentColor")}>
        <Row label={t("settings.appearance.followWin11")} hint={t("settings.appearance.followWin11Hint")}>
          <Toggle
            checked={settings.appearance.followWin11Accent}
            onChange={(v) => void onFollowWin11(v)}
          />
        </Row>
        <Row label={t("settings.appearance.customAccent")}>
          <input
            type="color"
            value={settings.appearance.customAccent}
            disabled={settings.appearance.followWin11Accent}
            onInput={(e) => {
              const v = e.currentTarget.value;
              update("customAccent", v);
              if (!settings.appearance.followWin11Accent) {
                document.documentElement.style.setProperty("--vm-accent", v);
              }
            }}
            class="h-7 w-12 cursor-pointer rounded border disabled:cursor-not-allowed disabled:opacity-50"
            style={{ "border-color": "var(--vm-border)" }}
          />
        </Row>
      </Section>
      <Section title={t("settings.appearance.display")}>
        <Row label={t("settings.appearance.dpi")} hint={t("settings.appearance.dpiHint")}>
          <Select
            value={settings.appearance.dpiOverride}
            options={[
              { value: "auto", label: t("settings.appearance.dpiAuto") },
              { value: "100", label: "100 %" },
              { value: "125", label: "125 %" },
              { value: "150", label: "150 %" },
              { value: "175", label: "175 %" },
              { value: "200", label: "200 %" },
              { value: "300", label: "300 %" },
            ]}
            onChange={(v) => onDpi(v as DpiOverride)}
          />
        </Row>
        <Row label={t("settings.appearance.mica")} hint={t("settings.appearance.micaHint")}>
          <Toggle
            checked={settings.appearance.micaEnabled}
            onChange={(v) => update("micaEnabled", v)}
          />
        </Row>
      </Section>
    </>
  );
};

const ThemePicker: Component<{
  value: ThemePref;
  onChange: (v: ThemePref) => void;
  options: { value: ThemePref; label: string }[];
}> = (props) => (
  <span class="flex gap-1">
    <For each={props.options}>
      {(o) => (
        <button
          type="button"
          onClick={() => props.onChange(o.value)}
          class="h-7 cursor-pointer rounded border px-3 text-[12px] transition-colors"
          style={{
            "background-color":
              props.value === o.value ? "var(--vm-accent)" : "var(--vm-surface-2)",
            "border-color":
              props.value === o.value ? "var(--vm-accent)" : "var(--vm-border)",
            color:
              props.value === o.value ? "var(--vm-accent-fg)" : "var(--vm-text)",
          }}
        >
          {o.label}
        </button>
      )}
    </For>
  </span>
);
