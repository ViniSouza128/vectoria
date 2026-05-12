import { createSignal, type Component } from "solid-js";
import { settings, setSettings, persistSettings, type Language } from "~/stores/settingsStore";
import { AVAILABLE_LOCALES, setLocale, t } from "~/i18n";
import { Section, Row, Toggle, Select, Button } from "./widgets";

export const GeneralTab: Component<{ onSaved: (m?: string) => void; onError: (m: string) => void }> = (props) => {
  const [checking, setChecking] = createSignal(false);
  const update = <K extends keyof typeof settings.general>(key: K, value: (typeof settings.general)[K]) => {
    setSettings("general", key, value);
    if (key === "language") setLocale(value as Language);
    void persistSettings();
    props.onSaved(t("settings.general.savedToast"));
  };
  const checkNow = async () => {
    setChecking(true);
    try {
      const url = settings.general.updateEndpoint;
      const res = await fetch(url, { method: "GET" }).catch(() => null);
      if (res && res.ok) {
        props.onSaved();
      } else {
        // No-op endpoint by default — surface the friendly message
        // instead of a stack so the demo button does something
        // visible without a real server.
        props.onError(t("settings.general.noServer", { url }));
      }
    } finally {
      setChecking(false);
    }
  };
  return (
    <>
      <Section title={t("settings.general.section")}>
        <Row label={t("settings.general.language")} hint={t("settings.general.languageHint")}>
          <Select
            value={settings.general.language}
            options={AVAILABLE_LOCALES.map((l) => ({ value: l.value, label: l.label }))}
            onChange={(v) => update("language", v as Language)}
          />
        </Row>
        <Row label={t("settings.general.skipWizard")} hint={t("settings.general.skipWizardHint")}>
          <Toggle
            checked={settings.general.skipWizardModePicker}
            onChange={(v) => update("skipWizardModePicker", v)}
          />
        </Row>
        <Row label={t("settings.general.checkUpdates")} hint={t("settings.general.checkUpdatesHint")}>
          <Toggle
            checked={settings.general.checkForUpdatesOnStartup}
            onChange={(v) => update("checkForUpdatesOnStartup", v)}
          />
        </Row>
        <Row label={t("settings.tutorial.show")} hint={t("settings.tutorial.showHint")}>
          <Toggle
            checked={settings.general.showTutorialOnNextLaunch}
            onChange={(v) => update("showTutorialOnNextLaunch", v)}
          />
        </Row>
      </Section>
      <Section title={t("settings.general.updateEndpoint")} hint={t("settings.general.updateEndpointHint")}>
        <Row label={t("settings.general.url")}>
          <input
            type="text"
            value={settings.general.updateEndpoint}
            onInput={(e) => update("updateEndpoint", e.currentTarget.value)}
            class="h-7 w-72 rounded border px-2 text-[12px] font-mono"
            style={{
              "background-color": "var(--vm-surface-2)",
              "border-color": "var(--vm-border)",
              color: "var(--vm-text)",
            }}
          />
        </Row>
        <Row label={t("settings.general.manualCheck")}>
          <Button onClick={checkNow} label={checking() ? t("settings.general.checking") : t("settings.general.checkNow")} disabled={checking()} />
        </Row>
      </Section>
    </>
  );
};
