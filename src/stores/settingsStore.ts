import { createStore } from "solid-js/store";

/**
 * Persistent app-wide settings. Mirrors the §4.10 spec across eight
 * sections (General, Performance, Appearance, Keyboard Shortcuts,
 * Default Export, Edit Segmentation, Vector Editor, Advanced).
 *
 * Persistence: opaque JSON at `%APPDATA%\Vectoria\settings.json` via
 * the `load_settings` / `save_settings` IPC commands. Same blob-owned
 * pattern as E19's preset store — bumping `SCHEMA_VERSION` invalidates
 * on-disk state at the next load (re-seeds defaults) and is the only
 * thing the frontend needs to do for shape changes.
 *
 * Keyboard shortcuts live in `lib/shortcuts.ts` and persist to
 * `shortcuts.json` independently — the Settings → Keyboard tab is a
 * view onto that store, not duplicated state here.
 */

const SCHEMA_VERSION = 1;

export type Language = "pt-BR" | "en";
export type GpuAcceleration = "auto" | "on" | "off";
export type ThemePref = "light" | "dark" | "auto";
export type DpiOverride = "auto" | "100" | "125" | "150" | "175" | "200" | "300";

export interface Settings {
  general: {
    language: Language;
    skipWizardModePicker: boolean;
    checkForUpdatesOnStartup: boolean;
    updateEndpoint: string;
    /** First-run tutorial gate. Defaults to true; the Tutorial sets
     *  it to false on Skip / Done. The Settings → General row lets
     *  the user re-enable it to see the tour again next session. */
    showTutorialOnNextLaunch: boolean;
  };
  performance: {
    gpuAcceleration: GpuAcceleration;
    /** Cache budget in GB (0.5–8.0). */
    maxMemoryCacheGb: number;
    /** 0 = use all logical cores. */
    vectorizeThreads: number;
  };
  appearance: {
    theme: ThemePref;
    followWin11Accent: boolean;
    /** Hex string `#RRGGBB`. Ignored when `followWin11Accent` is on. */
    customAccent: string;
    dpiOverride: DpiOverride;
    micaEnabled: boolean;
  };
  defaultExport: {
    /** Preset id from `exportPresetsStore` (string match — falls back
     *  silently if the id no longer exists). */
    presetId: string | null;
    folder: string | null;
    filenameTemplate: string;
  };
  editSegmentation: {
    brushSize: number;
    fillTolerance: number;
    wandTolerance: number;
  };
  vectorEditor: {
    snapToGuides: boolean;
    snapToGrid: boolean;
    snapToAnchors: boolean;
    snapToEdges: boolean;
    gridSizePx: number;
    /** Autosave interval in seconds. 0 disables autosave. */
    autosaveSeconds: number;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  general: {
    language: "pt-BR",
    skipWizardModePicker: false,
    checkForUpdatesOnStartup: false,
    updateEndpoint: "http://127.0.0.1/vectoria/updates",
    showTutorialOnNextLaunch: true,
  },
  performance: {
    gpuAcceleration: "auto",
    maxMemoryCacheGb: 2.0,
    vectorizeThreads: 0,
  },
  appearance: {
    theme: "auto",
    followWin11Accent: true,
    customAccent: "#0078D4",
    dpiOverride: "auto",
    micaEnabled: true,
  },
  defaultExport: {
    presetId: null,
    folder: null,
    filenameTemplate: "{name_no_ext}.{format}",
  },
  editSegmentation: {
    brushSize: 6,
    fillTolerance: 12,
    wandTolerance: 18,
  },
  vectorEditor: {
    snapToGuides: true,
    snapToGrid: false,
    snapToAnchors: true,
    snapToEdges: true,
    gridSizePx: 8,
    autosaveSeconds: 0,
  },
};

interface SettingsState extends Settings {
  loaded: boolean;
}

const [settings, setSettings] = createStore<SettingsState>({
  ...structuredClone(DEFAULT_SETTINGS),
  loaded: false,
});

export { settings, setSettings };

interface PersistedShape extends Settings {
  schema: number;
}

/** Boot-time loader. Idempotent — `App.tsx` calls it once and the
 *  Settings page re-calls it as a safety net. */
export async function initSettings(): Promise<void> {
  if (settings.loaded) return;
  try {
    const { ipc } = await import("~/lib/ipc");
    const raw = (await ipc.loadSettings()) as PersistedShape | null;
    if (raw && raw.schema === SCHEMA_VERSION) {
      setSettings(mergeWithDefaults(raw));
    }
  } catch {
    // First run / non-Tauri shell — keep defaults.
  }
  setSettings("loaded", true);
}

export async function persistSettings(): Promise<void> {
  try {
    const { ipc } = await import("~/lib/ipc");
    const payload: PersistedShape = {
      schema: SCHEMA_VERSION,
      general: settings.general,
      performance: settings.performance,
      appearance: settings.appearance,
      defaultExport: settings.defaultExport,
      editSegmentation: settings.editSegmentation,
      vectorEditor: settings.vectorEditor,
    };
    await ipc.saveSettings(payload);
  } catch (e) {
    console.warn("settings persist failed", e);
  }
}

/** Reset every section back to its compile-time default. Used by the
 *  Advanced tab's "Reset all settings" button. */
export async function resetSettings(): Promise<void> {
  const fresh = structuredClone(DEFAULT_SETTINGS);
  setSettings({ ...fresh, loaded: true });
  await persistSettings();
}

/** Shallow-merge persisted JSON over the defaults. New fields added
 *  in a later release get their default value (forward compat) and
 *  stale fields the user might have on disk get dropped silently. */
function mergeWithDefaults(raw: PersistedShape): Settings {
  const d = structuredClone(DEFAULT_SETTINGS);
  return {
    general: { ...d.general, ...(raw.general ?? {}) },
    performance: { ...d.performance, ...(raw.performance ?? {}) },
    appearance: { ...d.appearance, ...(raw.appearance ?? {}) },
    defaultExport: { ...d.defaultExport, ...(raw.defaultExport ?? {}) },
    editSegmentation: { ...d.editSegmentation, ...(raw.editSegmentation ?? {}) },
    vectorEditor: { ...d.vectorEditor, ...(raw.vectorEditor ?? {}) },
  };
}
