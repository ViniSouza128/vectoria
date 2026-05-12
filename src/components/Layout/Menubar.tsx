import { For, type Component, type JSX } from "solid-js";
import { Menubar } from "@kobalte/core/menubar";

/**
 * Vector-editor menubar. Mounted by the Vector Editor page only —
 * every menu item routes to a handler the page provides (which in
 * turn calls into `paper`, `vectorOps`, `vectorClipboard`, etc).
 *
 * The component is intentionally dumb: it knows nothing about the
 * scope or selection. Items disabled = the caller passes `undefined`
 * for the handler.
 */

export interface MenuItem {
  label: string;
  shortcut?: string;
  onSelect?: () => void;
}

export interface MenuGroup {
  label: string;
  items: Array<MenuItem | "separator">;
}

interface Props {
  groups: MenuGroup[];
}

export const VectorMenubar: Component<Props> = (props) => {
  return (
    <Menubar
      class="flex items-center gap-0.5 border-b px-2 py-1"
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
      }}
    >
      <For each={props.groups}>{(group) => <MenubarColumn group={group} />}</For>
    </Menubar>
  );
};

const MenubarColumn: Component<{ group: MenuGroup }> = (props) => {
  return (
    <Menubar.Menu>
      <Menubar.Trigger
        class="cursor-pointer rounded px-2 py-1 text-[12px] transition-colors data-[expanded]:bg-[var(--vm-surface-hover)]"
        style={{ color: "var(--vm-text)" }}
      >
        {props.group.label}
      </Menubar.Trigger>
      <Menubar.Portal>
        <Menubar.Content
          class="z-50 min-w-[200px] rounded border p-1 shadow-md"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            "box-shadow": "var(--vm-shadow)",
          }}
        >
          <For each={props.group.items}>
            {(item) =>
              item === "separator" ? (
                <Menubar.Separator
                  class="my-1 h-px"
                  style={{ "background-color": "var(--vm-border)" }}
                />
              ) : (
                <MenubarLine item={item} />
              )
            }
          </For>
        </Menubar.Content>
      </Menubar.Portal>
    </Menubar.Menu>
  );
};

const MenubarLine: Component<{ item: MenuItem }> = (props) => {
  const disabled = () => !props.item.onSelect;
  return (
    <Menubar.Item
      onSelect={() => props.item.onSelect?.()}
      disabled={disabled()}
      class="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-[12px] outline-none data-[highlighted]:bg-[var(--vm-surface-hover)] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
      style={{ color: "var(--vm-text)" }}
    >
      <span>{props.item.label}</span>
      {props.item.shortcut ? (
        <span class="ml-4 font-mono text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
          {props.item.shortcut}
        </span>
      ) : null}
    </Menubar.Item>
  );
};

/** Convenience: skip rendering disabled separators / collapse adjacent
 *  ones in the menu builder caller. Keeps the items list tidy. */
export function compact(items: Array<MenuItem | "separator">): Array<MenuItem | "separator"> {
  const out: Array<MenuItem | "separator"> = [];
  let lastWasSep = true;
  for (const it of items) {
    if (it === "separator") {
      if (!lastWasSep) {
        out.push(it);
        lastWasSep = true;
      }
    } else {
      out.push(it);
      lastWasSep = false;
    }
  }
  while (out.length > 0 && out[out.length - 1] === "separator") out.pop();
  return out;
}

// Keep the JSX import used so TS doesn't trim it — types travel via
// the Component generic.
export type _MenubarSig = JSX.Element;
