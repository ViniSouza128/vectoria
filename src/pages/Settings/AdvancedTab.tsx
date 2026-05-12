import { createSignal, type Component } from "solid-js";
import { AlertDialog } from "@kobalte/core/alert-dialog";
import { ipc } from "~/lib/ipc";
import { resetSettings } from "~/stores/settingsStore";
import { resetShortcuts } from "~/lib/shortcuts";
import { t } from "~/i18n";
import { Section, Row, Button } from "./widgets";

/**
 * Maintenance buttons. The "Reset all settings" path drops both the
 * settings store and the shortcuts registry back to factory state +
 * persists, so a single click really does mean "first-run again".
 *
 * `Open logs/configs folder` calls into `tauri-plugin-shell` to ask
 * the OS file manager to reveal `%APPDATA%\Vectoria`. The path comes
 * from Rust (`get_app_data_folder`) so per-platform branching stays
 * server-side.
 */
export const AdvancedTab: Component<{ onSaved: (m: string) => void; onError: (m: string) => void }> = (props) => {
  const [confirmReset, setConfirmReset] = createSignal(false);

  const onClearCaches = async () => {
    try {
      const bytes = await ipc.clearCaches();
      props.onSaved(t("settings.advanced.clearCachesToast", { kb: (bytes / 1024).toFixed(1) }));
    } catch (e) {
      props.onError((e as { message?: string })?.message ?? String(e));
    }
  };
  const onOpenFolder = async () => {
    try {
      await ipc.openAppDataFolder();
    } catch (e) {
      props.onError(`open folder: ${(e as { message?: string })?.message ?? e}`);
    }
  };
  const onResetAll = async () => {
    setConfirmReset(false);
    try {
      resetShortcuts();
      await resetSettings();
      props.onSaved(t("settings.advanced.resetToast"));
    } catch (e) {
      props.onError((e as { message?: string })?.message ?? String(e));
    }
  };

  return (
    <>
      <Section title={t("settings.advanced.maintenance")}>
        <Row label={t("settings.advanced.clearCaches")} hint={t("settings.advanced.clearCachesHint")}>
          <Button onClick={onClearCaches} label={t("settings.advanced.clearCaches")} />
        </Row>
        <Row label={t("settings.advanced.openFolder")}>
          <Button onClick={onOpenFolder} label={t("settings.advanced.openFolderBtn")} />
        </Row>
      </Section>
      <Section title={t("settings.advanced.danger")} hint={t("settings.advanced.dangerHint")}>
        <Row label={t("settings.advanced.resetAll")} hint={t("settings.advanced.resetAllHint")}>
          <Button onClick={() => setConfirmReset(true)} label={t("settings.advanced.resetAllBtn")} kind="danger" />
        </Row>
      </Section>

      <AlertDialog open={confirmReset()} onOpenChange={setConfirmReset}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay
            class="fixed inset-0 z-50"
            style={{ "background-color": "rgba(0,0,0,0.5)" }}
          />
          <div class="fixed inset-0 z-50 grid place-items-center p-6">
            <AlertDialog.Content
              class="w-[420px] rounded-lg border p-5 shadow-lg"
              style={{
                "background-color": "var(--vm-surface)",
                "border-color": "var(--vm-border)",
                "box-shadow": "var(--vm-shadow)",
              }}
            >
              <AlertDialog.Title class="text-sm font-semibold" style={{ color: "var(--vm-text)" }}>
                {t("settings.advanced.confirmTitle")}
              </AlertDialog.Title>
              <AlertDialog.Description class="mt-2 text-[12px]" style={{ color: "var(--vm-text-muted)" }}>
                {t("settings.advanced.confirmDesc")}
              </AlertDialog.Description>
              <div class="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  class="h-7 cursor-pointer rounded border px-3 text-[12px]"
                  style={{
                    "background-color": "var(--vm-surface)",
                    "border-color": "var(--vm-border)",
                    color: "var(--vm-text)",
                  }}
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  onClick={onResetAll}
                  class="h-7 cursor-pointer rounded border px-3 text-[12px]"
                  style={{
                    "background-color": "var(--vm-danger)",
                    "border-color": "var(--vm-danger)",
                    color: "var(--vm-accent-fg)",
                  }}
                >
                  {t("settings.advanced.confirmYes")}
                </button>
              </div>
            </AlertDialog.Content>
          </div>
        </AlertDialog.Portal>
      </AlertDialog>
    </>
  );
};
