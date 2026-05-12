import { type Component } from "solid-js";
import { settings, setSettings, persistSettings, type GpuAcceleration } from "~/stores/settingsStore";
import { t } from "~/i18n";
import { Section, Row, Slider, Select, NumberInput } from "./widgets";

export const PerformanceTab: Component = () => {
  const update = <K extends keyof typeof settings.performance>(key: K, value: (typeof settings.performance)[K]) => {
    setSettings("performance", key, value);
    void persistSettings();
  };
  return (
    <>
      <Section title={t("settings.performance.section")}>
        <Row label={t("settings.performance.gpu")} hint={t("settings.performance.gpuHint")}>
          <Select
            value={settings.performance.gpuAcceleration}
            options={[
              { value: "auto", label: t("settings.performance.gpuAuto") },
              { value: "on", label: t("settings.performance.gpuOn") },
              { value: "off", label: t("settings.performance.gpuOff") },
            ]}
            onChange={(v) => update("gpuAcceleration", v as GpuAcceleration)}
          />
        </Row>
        <Row label={t("settings.performance.maxCache")} hint={t("settings.performance.maxCacheHint")}>
          <Slider
            min={0.5}
            max={8}
            step={0.5}
            value={settings.performance.maxMemoryCacheGb}
            unit="GB"
            onInput={(v) => update("maxMemoryCacheGb", v)}
          />
        </Row>
        <Row label={t("settings.performance.vectorizeThreads")} hint={t("settings.performance.vectorizeThreadsHint")}>
          <NumberInput
            value={settings.performance.vectorizeThreads}
            min={0}
            max={64}
            step={1}
            onChange={(v) => update("vectorizeThreads", v)}
          />
        </Row>
      </Section>
    </>
  );
};
