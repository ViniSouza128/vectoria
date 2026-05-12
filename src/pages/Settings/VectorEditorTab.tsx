import { type Component } from "solid-js";
import { settings, setSettings, persistSettings } from "~/stores/settingsStore";
import { setSnapStore } from "~/stores/snapStore";
import { setVectorViewStore } from "~/stores/vectorViewStore";
import { t } from "~/i18n";
import { Section, Row, Toggle, NumberInput, Slider } from "./widgets";

/**
 * Vector Editor defaults. We mirror toggles directly into the live
 * `snapStore` + `vectorViewStore` so the next time the user lands in
 * the editor, the runtime state already matches the persisted
 * preference. Grid spacing flips immediately; autosave timer is
 * advisory only until E22 polish wires a real interval.
 */
export const VectorEditorTab: Component = () => {
  const update = <K extends keyof typeof settings.vectorEditor>(
    key: K,
    value: (typeof settings.vectorEditor)[K],
  ) => {
    setSettings("vectorEditor", key, value);
    void persistSettings();
  };
  const setSnap = (key: "snapToGuides" | "snapToGrid" | "snapToAnchors" | "snapToEdges", value: boolean) => {
    update(key, value);
    const target = (
      {
        snapToGuides: "toGuides",
        snapToGrid: "toGrid",
        snapToAnchors: "toAnchors",
        snapToEdges: "toEdges",
      } as const
    )[key];
    setSnapStore(target, value);
  };
  return (
    <>
      <Section title={t("settings.vector.snap")} hint={t("settings.vector.snapHint")}>
        <Row label={t("settings.vector.snapGuides")}>
          <Toggle checked={settings.vectorEditor.snapToGuides} onChange={(v) => setSnap("snapToGuides", v)} />
        </Row>
        <Row label={t("settings.vector.snapGrid")}>
          <Toggle checked={settings.vectorEditor.snapToGrid} onChange={(v) => setSnap("snapToGrid", v)} />
        </Row>
        <Row label={t("settings.vector.snapAnchors")}>
          <Toggle checked={settings.vectorEditor.snapToAnchors} onChange={(v) => setSnap("snapToAnchors", v)} />
        </Row>
        <Row label={t("settings.vector.snapEdges")}>
          <Toggle checked={settings.vectorEditor.snapToEdges} onChange={(v) => setSnap("snapToEdges", v)} />
        </Row>
      </Section>
      <Section title={t("settings.vector.grid")}>
        <Row label={t("settings.vector.gridSpacing")}>
          <NumberInput
            value={settings.vectorEditor.gridSizePx}
            min={1}
            max={256}
            step={1}
            onChange={(v) => {
              update("gridSizePx", v);
              setVectorViewStore("gridSize", v);
            }}
          />
        </Row>
      </Section>
      <Section title={t("settings.vector.autosave")} hint={t("settings.vector.autosaveHint")}>
        <Row label={t("settings.vector.interval")}>
          <Slider
            min={0}
            max={300}
            step={10}
            value={settings.vectorEditor.autosaveSeconds}
            unit={settings.vectorEditor.autosaveSeconds === 0 ? t("settings.vector.off") : "s"}
            onInput={(v) => update("autosaveSeconds", v)}
          />
        </Row>
      </Section>
    </>
  );
};
