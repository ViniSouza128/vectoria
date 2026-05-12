import { For, Show, createMemo, createSignal, type Component } from "solid-js";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { AlertTriangle, RotateCcw } from "lucide-solid";
import {
  captureCombo,
  exportShortcutsJson,
  findConflicts,
  importShortcutsJson,
  resetShortcuts,
  setShortcut,
  shortcutRegistry,
  type ShortcutEntry,
} from "~/lib/shortcuts";
import { t } from "~/i18n";
import { Section, Button } from "./widgets";

type Capturing = { id: string } | null;

/**
 * Browse + rebind table. Each row's combo cell is a click-to-capture
 * button — clicking enters capture mode, and the next non-modifier
 * keystroke becomes the new binding. Conflicts are computed live so
 * the user sees the offending row before committing.
 *
 * Import / Export pipe through the system clipboard (Tauri's plugin)
 * so a single user can copy bindings across machines without picking
 * a file location.
 */
export const ShortcutsTab: Component<{ onSaved: (m: string) => void; onError: (m: string) => void }> = (props) => {
  const [capturing, setCapturing] = createSignal<Capturing>(null);
  const [filter, setFilter] = createSignal("");

  const visible = createMemo(() => {
    const q = filter().toLowerCase().trim();
    if (!q) return shortcutRegistry.entries;
    return shortcutRegistry.entries.filter(
      (e) =>
        e.description.toLowerCase().includes(q) ||
        e.combo.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q),
    );
  });

  const startCapture = async (id: string) => {
    setCapturing({ id });
    try {
      const next = await captureCombo();
      if (next != null) {
        setShortcut(id, next);
        props.onSaved(t("settings.shortcuts.boundToast", { id, combo: prettyCombo(next) }));
      }
    } finally {
      setCapturing(null);
    }
  };

  const onReset = () => {
    resetShortcuts();
    props.onSaved(t("settings.shortcuts.resetToast"));
  };

  const onExport = async () => {
    try {
      await writeText(exportShortcutsJson());
      props.onSaved(t("settings.shortcuts.exportToast"));
    } catch (e) {
      props.onError(`clipboard write: ${(e as { message?: string })?.message ?? e}`);
    }
  };

  const onImport = async () => {
    try {
      const text = await readText();
      if (!text) {
        props.onError(t("settings.shortcuts.clipboardEmpty"));
        return;
      }
      const ok = importShortcutsJson(text);
      if (ok) props.onSaved(t("settings.shortcuts.importToast"));
      else props.onError(t("settings.shortcuts.importBadJson"));
    } catch (e) {
      props.onError(`clipboard read: ${(e as { message?: string })?.message ?? e}`);
    }
  };

  return (
    <>
      <Section title={t("settings.shortcuts.section")} hint={t("settings.shortcuts.hint")}>
        <div class="flex items-center gap-2">
          <input
            type="text"
            placeholder={t("settings.shortcuts.filter")}
            value={filter()}
            onInput={(e) => setFilter(e.currentTarget.value)}
            class="h-7 flex-1 rounded border px-2 text-[12px]"
            style={{
              "background-color": "var(--vm-surface-2)",
              "border-color": "var(--vm-border)",
              color: "var(--vm-text)",
            }}
          />
          <Button onClick={onReset} label={t("settings.shortcuts.resetDefaults")} />
          <Button onClick={onImport} label={t("settings.shortcuts.importJson")} />
          <Button onClick={onExport} label={t("settings.shortcuts.exportJson")} />
        </div>
        <table class="mt-2 w-full text-[12px]" style={{ "border-collapse": "collapse" }}>
          <thead>
            <tr>
              <th
                class="px-2 py-1 text-left text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--vm-text-muted)" }}
              >
                {t("settings.shortcuts.thAction")}
              </th>
              <th
                class="w-32 px-2 py-1 text-left text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--vm-text-muted)" }}
              >
                {t("settings.shortcuts.thScope")}
              </th>
              <th
                class="w-40 px-2 py-1 text-left text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--vm-text-muted)" }}
              >
                {t("settings.shortcuts.thShortcut")}
              </th>
              <th class="w-8" />
            </tr>
          </thead>
          <tbody>
            <For each={visible()}>
              {(row) => (
                <Row
                  row={row}
                  capturing={capturing()?.id === row.id}
                  onCapture={() => startCapture(row.id)}
                />
              )}
            </For>
          </tbody>
        </table>
      </Section>
    </>
  );
};

const Row: Component<{ row: ShortcutEntry; capturing: boolean; onCapture: () => void }> = (props) => {
  const conflicts = createMemo(() => findConflicts(props.row.id, props.row.combo));
  const restoreDefault = () => {
    setShortcut(props.row.id, props.row.defaultCombo);
  };
  const isDefault = () => props.row.combo === props.row.defaultCombo;
  return (
    <tr style={{ "border-top": "1px solid var(--vm-border)" }}>
      <td class="px-2 py-1.5" style={{ color: "var(--vm-text)" }}>
        <div class="flex flex-col">
          <span>{props.row.description}</span>
          <span class="text-[10px] font-mono" style={{ color: "var(--vm-text-faint)" }}>
            {props.row.id}
          </span>
        </div>
      </td>
      <td class="px-2 py-1.5">
        <span
          class="rounded px-1.5 py-0.5 font-mono text-[10px]"
          style={{ "background-color": "var(--vm-surface-2)", color: "var(--vm-text-muted)" }}
        >
          {props.row.scope}
        </span>
      </td>
      <td class="px-2 py-1.5">
        <span class="flex items-center gap-1.5">
          <button
            type="button"
            onClick={props.onCapture}
            class="h-6 cursor-pointer rounded border px-2 font-mono text-[11px]"
            style={{
              "background-color": props.capturing ? "var(--vm-accent)" : "var(--vm-surface-2)",
              "border-color": props.capturing ? "var(--vm-accent)" : "var(--vm-border)",
              color: props.capturing ? "var(--vm-accent-fg)" : "var(--vm-text)",
            }}
          >
            {props.capturing ? t("settings.shortcuts.pressKey") : prettyCombo(props.row.combo) || t("settings.shortcuts.none")}
          </button>
          <Show when={conflicts().length > 0}>
            <span
              class="flex items-center gap-1 text-[10px]"
              style={{ color: "var(--vm-danger)" }}
              title={`Conflicts with: ${conflicts().join(", ")}`}
            >
              <AlertTriangle size={10} />
              {conflicts().length}
            </span>
          </Show>
        </span>
      </td>
      <td class="px-2 py-1.5">
        <Show when={!isDefault()}>
          <button
            type="button"
            onClick={restoreDefault}
            title={`Restore default: ${prettyCombo(props.row.defaultCombo)}`}
            class="grid h-5 w-5 cursor-pointer place-items-center rounded transition-colors"
            style={{ color: "var(--vm-text-faint)" }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
          >
            <RotateCcw size={10} />
          </button>
        </Show>
      </td>
    </tr>
  );
};

/** Pretty-print a combo the way menubars do — Ctrl+Shift+S rather
 *  than the registry's lowercase storage form. */
function prettyCombo(combo: string): string {
  return combo
    .split("+")
    .map((part) => {
      if (part === "ctrl") return "Ctrl";
      if (part === "shift") return "Shift";
      if (part === "alt") return "Alt";
      if (part === "meta") return "Meta";
      if (part.length === 1) return part.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("+");
}
