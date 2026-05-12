import { type Component } from "solid-js";
import { settings, setSettings, persistSettings } from "~/stores/settingsStore";
import { t } from "~/i18n";
import { Section, Row, Slider } from "./widgets";

/**
 * Edit Segmentation defaults — the toolStore reads these on entry to
 * seed brush size and tolerances. Changes take effect the next time
 * the user opens an image.
 */
export const EditSegmentationTab: Component = () => {
  const update = <K extends keyof typeof settings.editSegmentation>(
    key: K,
    value: (typeof settings.editSegmentation)[K],
  ) => {
    setSettings("editSegmentation", key, value);
    void persistSettings();
  };
  return (
    <>
      <Section title={t("settings.editSeg.section")}>
        <Row label={t("settings.editSeg.brush")}>
          <Slider
            min={1}
            max={32}
            step={1}
            value={settings.editSegmentation.brushSize}
            unit="px"
            onInput={(v) => update("brushSize", v)}
          />
        </Row>
        <Row label={t("settings.editSeg.fill")} hint={t("settings.editSeg.fillHint")}>
          <Slider
            min={0}
            max={50}
            step={1}
            value={settings.editSegmentation.fillTolerance}
            onInput={(v) => update("fillTolerance", v)}
          />
        </Row>
        <Row label={t("settings.editSeg.wand")}>
          <Slider
            min={0}
            max={50}
            step={1}
            value={settings.editSegmentation.wandTolerance}
            onInput={(v) => update("wandTolerance", v)}
          />
        </Row>
      </Section>
    </>
  );
};
