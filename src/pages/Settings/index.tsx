import {
  createSignal,
  onMount,
  type Component,
} from "solid-js";
import { Tabs } from "@kobalte/core/tabs";
import {
  Cog,
  Cpu,
  Palette,
  Keyboard,
  PackageOpen,
  Eraser,
  Pen,
  Wrench,
} from "lucide-solid";
import { initSettings, persistSettings } from "~/stores/settingsStore";
import { initShortcuts } from "~/lib/shortcuts";
import { t } from "~/i18n";
import { GeneralTab } from "./GeneralTab";
import { PerformanceTab } from "./PerformanceTab";
import { AppearanceTab } from "./AppearanceTab";
import { ShortcutsTab } from "./ShortcutsTab";
import { DefaultExportTab } from "./DefaultExportTab";
import { EditSegmentationTab } from "./EditSegmentationTab";
import { VectorEditorTab } from "./VectorEditorTab";
import { AdvancedTab } from "./AdvancedTab";

/**
 * E20 Settings page. Eight sections behind a vertical tab list
 * (Kobalte `Tabs` with `orientation="vertical"`). The tabs are
 * presentation-only — every section reads/writes the same
 * `settings` store, which auto-persists on every change.
 *
 * Flash row at the bottom surfaces save/reset/clear-cache results so
 * each tab doesn't reinvent its own status banner.
 */
export const SettingsPage: Component = () => {
  const [flash, setFlash] = createSignal<{ kind: "ok" | "err"; msg: string } | null>(null);
  onMount(() => {
    void initSettings();
    void initShortcuts();
  });
  const showOk = (msg: string) => setFlash({ kind: "ok", msg });
  const showErr = (msg: string) => setFlash({ kind: "err", msg });
  return (
    <div class="flex h-full min-h-0 flex-col">
      <header
        class="flex items-center gap-3 border-b px-4 py-2"
        style={{ "border-color": "var(--vm-border)" }}
      >
        <h1 class="text-sm font-semibold">{t("settings.title")}</h1>
        <span class="text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
          {t("settings.subtitle")}
        </span>
      </header>

      <Tabs
        defaultValue="general"
        orientation="vertical"
        class="flex min-h-0 flex-1 overflow-hidden"
      >
        <Tabs.List
          class="flex w-52 shrink-0 flex-col gap-0.5 border-r p-2"
          style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
        >
          <TabTrigger value="general" icon={Cog} label={t("settings.tabs.general")} />
          <TabTrigger value="performance" icon={Cpu} label={t("settings.tabs.performance")} />
          <TabTrigger value="appearance" icon={Palette} label={t("settings.tabs.appearance")} />
          <TabTrigger value="shortcuts" icon={Keyboard} label={t("settings.tabs.keyboard")} />
          <TabTrigger value="default-export" icon={PackageOpen} label={t("settings.tabs.defaultExport")} />
          <TabTrigger value="edit-seg" icon={Eraser} label={t("settings.tabs.editSegmentation")} />
          <TabTrigger value="vector" icon={Pen} label={t("settings.tabs.vector")} />
          <TabTrigger value="advanced" icon={Wrench} label={t("settings.tabs.advanced")} />
        </Tabs.List>

        <div class="min-h-0 flex-1 overflow-y-auto p-6">
          <Tabs.Content value="general">
            <GeneralTab onSaved={() => showOk("General preferences saved.")} onError={showErr} />
          </Tabs.Content>
          <Tabs.Content value="performance">
            <PerformanceTab />
          </Tabs.Content>
          <Tabs.Content value="appearance">
            <AppearanceTab />
          </Tabs.Content>
          <Tabs.Content value="shortcuts">
            <ShortcutsTab onSaved={showOk} onError={showErr} />
          </Tabs.Content>
          <Tabs.Content value="default-export">
            <DefaultExportTab onError={showErr} />
          </Tabs.Content>
          <Tabs.Content value="edit-seg">
            <EditSegmentationTab />
          </Tabs.Content>
          <Tabs.Content value="vector">
            <VectorEditorTab />
          </Tabs.Content>
          <Tabs.Content value="advanced">
            <AdvancedTab onSaved={showOk} onError={showErr} />
          </Tabs.Content>
        </div>
      </Tabs>

      {flash() ? (
        <div
          class="border-t px-4 py-2 text-[11px]"
          style={{
            "border-color": flash()!.kind === "ok" ? "var(--vm-success)" : "var(--vm-danger)",
            "background-color":
              flash()!.kind === "ok"
                ? "color-mix(in srgb, var(--vm-success) 10%, transparent)"
                : "color-mix(in srgb, var(--vm-danger) 10%, transparent)",
            color: flash()!.kind === "ok" ? "var(--vm-success)" : "var(--vm-danger)",
          }}
        >
          {flash()!.msg}
        </div>
      ) : null}
    </div>
  );
};

const TabTrigger: Component<{
  value: string;
  icon: Component<{ size?: number }>;
  label: string;
}> = (props) => (
  <Tabs.Trigger
    value={props.value}
    class="flex h-9 cursor-pointer items-center gap-2 rounded px-3 text-[12px] transition-colors data-[selected]:bg-[var(--vm-accent)] data-[selected]:text-[var(--vm-accent-fg)]"
    style={{ color: "var(--vm-text)" }}
  >
    <props.icon size={14} />
    <span class="flex-1 text-left">{props.label}</span>
  </Tabs.Trigger>
);

/** `persistSettings` re-exported here so individual tabs don't have
 *  to import from the store directly. */
export { persistSettings };

// Default export so the Router can `lazy(() => import(...))` this
// page later if its bundle grows — for now the page is small enough
// to ship eagerly.
export default SettingsPage;
