import { createSignal, onMount, type Component } from "solid-js";
import { AppShell } from "~/components/Layout/AppShell";
import { Router } from "~/components/Layout/Router";
import { applyTheme, watchSystemTheme } from "~/theme/applyTheme";
import { uiStore, setUiStore } from "~/stores/uiStore";
import { setSnapStore } from "~/stores/snapStore";
import { setVectorViewStore } from "~/stores/vectorViewStore";
import { initSettings, settings } from "~/stores/settingsStore";
import { initShortcuts } from "~/lib/shortcuts";
import { setLocale } from "~/i18n";
import { Tutorial, shouldShowTutorial } from "~/components/Tutorial/Tutorial";
import { ipc } from "~/lib/ipc";

const App: Component = () => {
  const [tutorialOpen, setTutorialOpen] = createSignal(false);
  onMount(() => {
    // Boot order: load persisted preferences, then apply them to the
    // runtime stores so the first paint already reflects the user's
    // last-saved theme / snap toggles / grid size. Settings load is
    // async but cheap — the synchronous defaults render in the
    // meantime, and the post-load apply call below is idempotent.
    void Promise.all([initSettings(), initShortcuts()]).then(() => {
      if (settings.appearance.theme && settings.appearance.theme !== uiStore.theme) {
        setUiStore("theme", settings.appearance.theme);
      }
      applyTheme(settings.appearance.theme ?? uiStore.theme);
      const sk = settings.vectorEditor;
      setSnapStore("toGuides", sk.snapToGuides);
      setSnapStore("toGrid", sk.snapToGrid);
      setSnapStore("toAnchors", sk.snapToAnchors);
      setSnapStore("toEdges", sk.snapToEdges);
      setVectorViewStore("gridSize", sk.gridSizePx);
      setLocale(settings.general.language);
      applyDpiOverride(settings.appearance.dpiOverride);
      // First-run / re-armed tutorial. After dismissal the Tutorial
      // component writes the gate back to `false` and persists, so
      // subsequent launches stay quiet.
      if (shouldShowTutorial()) setTutorialOpen(true);
      if (settings.appearance.followWin11Accent) {
        void ipc
          .getWin11Accent()
          .then((hex) => {
            if (hex) document.documentElement.style.setProperty("--vm-accent", hex);
          })
          .catch(() => {
            /* outside Tauri — keep the CSS default. */
          });
      } else if (settings.appearance.customAccent) {
        document.documentElement.style.setProperty("--vm-accent", settings.appearance.customAccent);
      }
    });

    applyTheme(uiStore.theme);
    const stop = watchSystemTheme();
    return () => stop();
  });

  return (
    <>
      <AppShell>
        <Router />
      </AppShell>
      <Tutorial open={tutorialOpen()} onClose={() => setTutorialOpen(false)} />
    </>
  );
};

/**
 * Per-monitor DPI scaling. Tauri 2 already honours Windows' DPI
 * awareness at the OS level, so "auto" leaves the document
 * untouched. The other values force a CSS `zoom` factor on the root
 * so users with high-DPI screens that the OS reports too
 * conservatively (eg. 175 % at 4K) can boost the UI without going
 * through Display Settings. See DECISIONS 073.
 */
function applyDpiOverride(mode: string) {
  const factor: Record<string, number> = {
    auto: 1,
    "100": 1,
    "125": 1.25,
    "150": 1.5,
    "175": 1.75,
    "200": 2,
    "300": 3,
  };
  const f = factor[mode] ?? 1;
  document.documentElement.style.zoom = f === 1 ? "" : String(f);
}

export default App;
