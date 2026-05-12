import { For, Show, onMount, type Component } from "solid-js";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { settings, setSettings, persistSettings } from "~/stores/settingsStore";
import {
  exportPresetsStore,
  initExportPresets,
} from "~/stores/exportPresetsStore";
import { t } from "~/i18n";
import { Section, Row, Select, Button } from "./widgets";

/**
 * Pulls the default-preset id from `exportPresetsStore` so the dropdown
 * lists whatever the user actually has (built-ins + custom). Picking a
 * folder uses the same Tauri open dialog as the preset multi-folder
 * list — settings stores only the path, not an active handle.
 */
export const DefaultExportTab: Component<{ onError: (m: string) => void }> = (props) => {
  onMount(() => {
    void initExportPresets();
  });
  const update = <K extends keyof typeof settings.defaultExport>(key: K, value: (typeof settings.defaultExport)[K]) => {
    setSettings("defaultExport", key, value);
    void persistSettings();
  };
  const pickFolder = async () => {
    try {
      const picked = await openDialog({ directory: true, multiple: false });
      if (typeof picked === "string") update("folder", picked);
    } catch (e) {
      props.onError(`folder pick: ${(e as { message?: string })?.message ?? e}`);
    }
  };
  return (
    <>
      <Section title={t("settings.defaultExport.section")}>
        <Row label={t("settings.defaultExport.preset")}>
          <Select
            value={settings.defaultExport.presetId ?? ""}
            options={[
              { value: "", label: t("settings.defaultExport.none") },
              ...exportPresetsStore.presets.map((p) => ({ value: p.id, label: p.name })),
            ]}
            onChange={(v) => update("presetId", v || null)}
          />
        </Row>
        <Row label={t("settings.defaultExport.folder")} hint={t("settings.defaultExport.folderHint")}>
          <span class="flex items-center gap-2">
            <Show
              when={settings.defaultExport.folder}
              fallback={
                <span class="text-[11px] italic" style={{ color: "var(--vm-text-faint)" }}>
                  {t("settings.defaultExport.notSet")}
                </span>
              }
            >
              <span class="font-mono text-[11px]" style={{ color: "var(--vm-text)" }}>
                {settings.defaultExport.folder}
              </span>
            </Show>
            <Button onClick={pickFolder} label={t("common.browse")} />
            <Show when={settings.defaultExport.folder}>
              <Button onClick={() => update("folder", null)} label={t("common.clear")} />
            </Show>
          </span>
        </Row>
        <Row label={t("settings.defaultExport.template")} hint={t("settings.defaultExport.templateHint")}>
          <input
            type="text"
            value={settings.defaultExport.filenameTemplate}
            onInput={(e) => update("filenameTemplate", e.currentTarget.value)}
            class="h-7 w-72 rounded border px-2 text-[12px] font-mono"
            style={{
              "background-color": "var(--vm-surface-2)",
              "border-color": "var(--vm-border)",
              color: "var(--vm-text)",
            }}
          />
        </Row>
      </Section>
      <Show when={exportPresetsStore.presets.length === 0}>
        <p class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
          {t("settings.defaultExport.noPresets")}
        </p>
      </Show>
      <Show when={exportPresetsStore.presets.length > 0}>
        <details class="mt-2 rounded border p-2 text-[11px]" style={{ "border-color": "var(--vm-border)" }}>
          <summary class="cursor-pointer" style={{ color: "var(--vm-text-muted)" }}>
            {t("settings.defaultExport.availablePresets", { count: String(exportPresetsStore.presets.length) })}
          </summary>
          <ul class="mt-1 flex flex-col gap-0.5 pl-3">
            <For each={exportPresetsStore.presets}>
              {(p) => (
                <li class="font-mono" style={{ color: "var(--vm-text-faint)" }}>
                  {p.id} — {p.formats.length} format{p.formats.length === 1 ? "" : "s"}
                </li>
              )}
            </For>
          </ul>
        </details>
      </Show>
    </>
  );
};
