import { Show, type Component, type JSX } from "solid-js";
import { Tooltip as KobalteTooltip } from "@kobalte/core/tooltip";
import { getShortcutCombo } from "~/lib/shortcuts";

/**
 * Hover tooltip with optional shortcut display.
 *
 * Usage:
 *   <Tooltip label="Save" shortcut="save">
 *     <IconButton …/>
 *   </Tooltip>
 *
 * `shortcut` is a *shortcut id* (matches `ShortcutEntry.id` in
 * `lib/shortcuts.ts`). The tooltip looks up the current binding so
 * rebinding in Settings → Keyboard flips every tooltip's hint at
 * once without component churn.
 *
 * If the id isn't in the registry, the shortcut chip is hidden —
 * less noise than rendering a stub.
 */

interface Props {
  label: string;
  /** Shortcut id from `SHORTCUTS` (e.g. `"save"`, `"vec-rulers"`). */
  shortcut?: string;
  placement?: "top" | "bottom" | "left" | "right";
  children: JSX.Element;
}

export const Tooltip: Component<Props> = (props) => {
  const combo = () => (props.shortcut ? getShortcutCombo(props.shortcut) : null);
  return (
    <KobalteTooltip placement={props.placement ?? "bottom"} openDelay={350} closeDelay={100}>
      <KobalteTooltip.Trigger as="span" class="inline-flex">
        {props.children}
      </KobalteTooltip.Trigger>
      <KobalteTooltip.Portal>
        <KobalteTooltip.Content
          class="z-[200] flex items-center gap-2 rounded border px-2 py-1 text-[11px] shadow-md"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            "box-shadow": "var(--vm-shadow)",
            color: "var(--vm-text)",
          }}
        >
          <span>{props.label}</span>
          <Show when={combo()}>
            {(c) => (
              <span class="font-mono text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
                {prettyCombo(c())}
              </span>
            )}
          </Show>
        </KobalteTooltip.Content>
      </KobalteTooltip.Portal>
    </KobalteTooltip>
  );
};

/** Pretty-print a combo identically to how the Settings → Keyboard
 *  tab renders one. Duplicated here (vs imported from the Settings
 *  tab) so the common tooltip stays free of page imports. */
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
