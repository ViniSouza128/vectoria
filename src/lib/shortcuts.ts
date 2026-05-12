import { onCleanup, onMount } from "solid-js";
import { createStore } from "solid-js/store";
import type { WizardPage } from "~/stores/uiStore";

/**
 * Mutable shortcut registry. Originally a compile-time array; E20
 * promoted it to a Solid store so the Settings → Keyboard Shortcuts
 * tab can rebind any entry at runtime and persist the change to
 * `%APPDATA%\Vectoria\shortcuts.json`.
 *
 * Migration shape: every call site that registered a hard-coded combo
 * still works (`useShortcut("ctrl+s", fn)`) — the hook resolves the
 * combo through the registry, so the user can map `Ctrl+S` to
 * something else and the same handler reacts to the new combo
 * without a code change. The lookup is keyed by *default* combo, so
 * a rebound entry still maps a stable identity (the original combo)
 * to a moving target (the user's new combo).
 *
 * See DECISIONS 069 for the original-combo-as-lookup-key choice.
 */

export interface ShortcutDef {
  id: string;
  /** The original (factory-default) key combo. Acts as a stable
   *  lookup key — `useShortcut("ctrl+s", fn)` matches the row whose
   *  `defaultCombo === "ctrl+s"`. */
  defaultCombo: string;
  scope: "global" | WizardPage;
  description: string;
}

export interface ShortcutEntry extends ShortcutDef {
  /** Current binding. Equals `defaultCombo` until the user rebinds. */
  combo: string;
}

const DEFAULT_DEFS: ShortcutDef[] = [
  // global
  { id: "open-file",       defaultCombo: "ctrl+o",        scope: "global", description: "Open image file" },
  { id: "open-project",    defaultCombo: "ctrl+shift+o",  scope: "global", description: "Open project (.vmproj)" },
  { id: "save",            defaultCombo: "ctrl+s",        scope: "global", description: "Save project" },
  { id: "save-as",         defaultCombo: "ctrl+shift+s",  scope: "global", description: "Save As" },
  { id: "undo",            defaultCombo: "ctrl+z",        scope: "global", description: "Undo" },
  { id: "redo",            defaultCombo: "ctrl+y",        scope: "global", description: "Redo" },
  { id: "redo-alt",        defaultCombo: "ctrl+shift+z",  scope: "global", description: "Redo (alt)" },
  { id: "toggle-bitmap",   defaultCombo: "b",             scope: "global", description: "Toggle Bitmap layer" },
  { id: "toggle-vector",   defaultCombo: "v",             scope: "global", description: "Toggle Vector layer" },
  { id: "toggle-segments", defaultCombo: "s",             scope: "global", description: "Toggle Segments layer" },
  { id: "toggle-paths",    defaultCombo: "p",             scope: "global", description: "Toggle Paths overlay" },
  { id: "help",            defaultCombo: "f1",            scope: "global", description: "Help" },

  // Vector Editor — Illustrator-style.
  { id: "vec-selection",        defaultCombo: "v",       scope: "vector-editor", description: "Selection" },
  { id: "vec-direct-selection", defaultCombo: "a",       scope: "vector-editor", description: "Direct Selection" },
  { id: "vec-pen",              defaultCombo: "p",       scope: "vector-editor", description: "Pen" },
  { id: "vec-add-anchor",       defaultCombo: "+",       scope: "vector-editor", description: "Add Anchor" },
  { id: "vec-delete-anchor",    defaultCombo: "-",       scope: "vector-editor", description: "Delete Anchor" },
  { id: "vec-convert-anchor",   defaultCombo: "shift+c", scope: "vector-editor", description: "Convert Anchor" },
  { id: "vec-width",            defaultCombo: "shift+w", scope: "vector-editor", description: "Width" },
  { id: "vec-line",             defaultCombo: "\\",      scope: "vector-editor", description: "Line" },
  { id: "vec-rect",             defaultCombo: "m",       scope: "vector-editor", description: "Rectangle" },
  { id: "vec-ellipse",          defaultCombo: "l",       scope: "vector-editor", description: "Ellipse" },
  { id: "vec-star",             defaultCombo: "shift+s", scope: "vector-editor", description: "Star" },
  { id: "vec-polygon",          defaultCombo: "shift+p", scope: "vector-editor", description: "Polygon" },
  { id: "vec-eyedropper",       defaultCombo: "i",       scope: "vector-editor", description: "Eyedropper" },
  { id: "vec-hand",             defaultCombo: "h",       scope: "vector-editor", description: "Hand (Space)" },
  { id: "vec-zoom",             defaultCombo: "z",       scope: "vector-editor", description: "Zoom" },
  { id: "vec-bring-forward",    defaultCombo: "ctrl+]",        scope: "vector-editor", description: "Bring Forward" },
  { id: "vec-send-backward",    defaultCombo: "ctrl+[",        scope: "vector-editor", description: "Send Backward" },
  { id: "vec-bring-to-front",   defaultCombo: "ctrl+shift+]",  scope: "vector-editor", description: "Bring to Front" },
  { id: "vec-send-to-back",     defaultCombo: "ctrl+shift+[",  scope: "vector-editor", description: "Send to Back" },

  // E17 — view toggles + group/lock/hide + clipboard.
  { id: "vec-rulers",           defaultCombo: "ctrl+r",        scope: "vector-editor", description: "Toggle rulers" },
  { id: "vec-grid",             defaultCombo: "ctrl+'",        scope: "vector-editor", description: "Toggle grid" },
  { id: "vec-outline",          defaultCombo: "ctrl+y",        scope: "vector-editor", description: "Toggle Outline mode" },
  { id: "vec-guides-visible",   defaultCombo: "ctrl+;",        scope: "vector-editor", description: "Toggle guides" },
  { id: "vec-guides-locked",    defaultCombo: "ctrl+alt+;",    scope: "vector-editor", description: "Lock guides" },
  { id: "vec-clear-guides",     defaultCombo: "ctrl+alt+g",    scope: "vector-editor", description: "Clear all guides" },
  { id: "vec-group",            defaultCombo: "ctrl+g",        scope: "vector-editor", description: "Group selection" },
  { id: "vec-ungroup",          defaultCombo: "ctrl+shift+g",  scope: "vector-editor", description: "Ungroup selection" },
  { id: "vec-lock",             defaultCombo: "ctrl+2",        scope: "vector-editor", description: "Lock selection" },
  { id: "vec-unlock-all",       defaultCombo: "ctrl+alt+2",    scope: "vector-editor", description: "Unlock all" },
  { id: "vec-hide",             defaultCombo: "ctrl+3",        scope: "vector-editor", description: "Hide selection" },
  { id: "vec-show-all",         defaultCombo: "ctrl+alt+3",    scope: "vector-editor", description: "Show all" },
  { id: "vec-copy",             defaultCombo: "ctrl+c",        scope: "vector-editor", description: "Copy" },
  { id: "vec-paste",            defaultCombo: "ctrl+v",        scope: "vector-editor", description: "Paste" },
  { id: "vec-paste-in-place",   defaultCombo: "ctrl+shift+v",  scope: "vector-editor", description: "Paste in place" },
  { id: "vec-duplicate",        defaultCombo: "ctrl+d",        scope: "vector-editor", description: "Duplicate" },
  { id: "vec-snap-grid",        defaultCombo: "ctrl+shift+'",  scope: "vector-editor", description: "Toggle snap to grid" },
];

interface RegistryState {
  entries: ShortcutEntry[];
  /** Bumped by `setShortcut` so callers that subscribe (the hook) can
   *  see "something rebound" without diffing the array. */
  generation: number;
  loaded: boolean;
}

const [shortcutRegistry, setShortcutRegistry] = createStore<RegistryState>({
  entries: DEFAULT_DEFS.map((d) => ({ ...d, combo: d.defaultCombo })),
  generation: 0,
  loaded: false,
});

export { shortcutRegistry };

/** Back-compat alias for code that still imports the old constant
 *  array. New code should prefer `shortcutRegistry.entries`. */
export const SHORTCUTS = shortcutRegistry.entries;

/** Listener handler shape — matches the original `Handler`. */
export type Handler = (e: KeyboardEvent) => void;

function normalize(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("ctrl");
  if (e.shiftKey) parts.push("shift");
  if (e.altKey) parts.push("alt");
  parts.push(e.key.toLowerCase());
  return parts.join("+");
}

/**
 * Subscribe a single shortcut while a component is mounted. `combo`
 * is matched against each registry row's `defaultCombo`; if found,
 * the hook fires on the row's *current* `combo` value (so rebinding
 * takes effect immediately). If no row matches, the hook treats
 * `combo` as a literal binding and listens for it directly.
 */
export function useShortcut(combo: string, handler: Handler) {
  const liveCombo = (): string => {
    const e = shortcutRegistry.entries.find((row) => row.defaultCombo === combo);
    return e ? e.combo : combo;
  };
  const onKey = (e: KeyboardEvent) => {
    if (normalize(e) === liveCombo()) {
      e.preventDefault();
      handler(e);
    }
  };
  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => window.removeEventListener("keydown", onKey));
}

/** Read the current binding for a row by id. */
export function getShortcutCombo(id: string): string | null {
  return shortcutRegistry.entries.find((e) => e.id === id)?.combo ?? null;
}

/**
 * Rebind a single entry. Empty / null `combo` clears the binding
 * (entry stays in the registry but won't fire). Persists in the
 * background via `ipc.saveShortcuts`.
 */
export function setShortcut(id: string, combo: string) {
  setShortcutRegistry("entries", (list) =>
    list.map((e) => (e.id === id ? { ...e, combo } : e)),
  );
  setShortcutRegistry("generation", (n) => (n + 1) & 0xffff_ffff);
  void persistShortcuts();
}

/** Reset every entry to its factory default. */
export function resetShortcuts() {
  setShortcutRegistry("entries", (list) =>
    list.map((e) => ({ ...e, combo: e.defaultCombo })),
  );
  setShortcutRegistry("generation", (n) => (n + 1) & 0xffff_ffff);
  void persistShortcuts();
}

/** Conflict scan: rows that share a combo *and* a scope (or one is
 *  global) collide. Returns the ids that share `combo` with `selfId`
 *  for the Settings UI's red warning. */
export function findConflicts(selfId: string, combo: string): string[] {
  if (!combo) return [];
  const self = shortcutRegistry.entries.find((e) => e.id === selfId);
  if (!self) return [];
  return shortcutRegistry.entries
    .filter(
      (e) =>
        e.id !== selfId &&
        e.combo === combo &&
        (e.scope === "global" || self.scope === "global" || e.scope === self.scope),
    )
    .map((e) => e.id);
}

// ─────────────────────────────────────────────────────────────────────────────
// Persistence — load on boot, save on every mutation.
// ─────────────────────────────────────────────────────────────────────────────

interface PersistedShape {
  schema: number;
  bindings: Array<{ id: string; combo: string }>;
}

const SCHEMA_VERSION = 1;

export async function initShortcuts(): Promise<void> {
  if (shortcutRegistry.loaded) return;
  try {
    const { ipc } = await import("~/lib/ipc");
    const raw = (await ipc.loadShortcuts()) as PersistedShape | null;
    if (raw && raw.schema === SCHEMA_VERSION && Array.isArray(raw.bindings)) {
      const byId = new Map(raw.bindings.map((b) => [b.id, b.combo]));
      setShortcutRegistry("entries", (list) =>
        list.map((e) => (byId.has(e.id) ? { ...e, combo: byId.get(e.id)! } : e)),
      );
    }
  } catch {
    // First run / non-Tauri env — keep defaults.
  }
  setShortcutRegistry("loaded", true);
}

export async function persistShortcuts(): Promise<void> {
  try {
    const { ipc } = await import("~/lib/ipc");
    const bindings = shortcutRegistry.entries.map((e) => ({ id: e.id, combo: e.combo }));
    await ipc.saveShortcuts({ schema: SCHEMA_VERSION, bindings });
  } catch {
    // Outside Tauri shell or IO error — fine to swallow, the in-memory
    // store stays consistent until next save attempt.
  }
}

/** Export the user's bindings as a JSON string (UI hands this to the
 *  clipboard or a file dialog). */
export function exportShortcutsJson(): string {
  const bindings = shortcutRegistry.entries.map((e) => ({ id: e.id, combo: e.combo }));
  return JSON.stringify({ schema: SCHEMA_VERSION, bindings }, null, 2);
}

/** Import a previously-exported JSON blob. Silently drops rows whose
 *  ids aren't in the current registry. */
export function importShortcutsJson(json: string): boolean {
  try {
    const parsed = JSON.parse(json) as PersistedShape;
    if (parsed.schema !== SCHEMA_VERSION || !Array.isArray(parsed.bindings)) return false;
    const byId = new Map(parsed.bindings.map((b) => [b.id, b.combo]));
    setShortcutRegistry("entries", (list) =>
      list.map((e) => (byId.has(e.id) ? { ...e, combo: byId.get(e.id)! } : e)),
    );
    setShortcutRegistry("generation", (n) => (n + 1) & 0xffff_ffff);
    void persistShortcuts();
    return true;
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Capture mode — used by the Settings UI to record the next keystroke.
// ─────────────────────────────────────────────────────────────────────────────

/** Record one key event and resolve to its normalised combo. Returns
 *  null if the user pressed `Escape` (cancel). */
export function captureCombo(): Promise<string | null> {
  return new Promise((resolve) => {
    const onKey = (e: KeyboardEvent) => {
      // Ignore standalone modifier presses; wait for a real key.
      const key = e.key.toLowerCase();
      if (["control", "shift", "alt", "meta"].includes(key)) return;
      e.preventDefault();
      e.stopPropagation();
      window.removeEventListener("keydown", onKey, true);
      if (key === "escape") {
        resolve(null);
        return;
      }
      resolve(normalize(e));
    };
    window.addEventListener("keydown", onKey, true);
  });
}
