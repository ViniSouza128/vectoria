import { For, type Component } from "solid-js";
import { toolStore, setActiveTool, listTools } from "~/stores/toolStore";
import type { Tool } from "~/lib/tools/types";

export const ToolPalette: Component = () => {
  return (
    <aside
      class="flex h-full w-12 shrink-0 flex-col gap-0.5 rounded-lg border p-1"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <For each={listTools()}>{(tool) => <ToolButton tool={tool} />}</For>
    </aside>
  );
};

const ToolButton: Component<{ tool: Tool }> = (props) => {
  const active = () => toolStore.activeToolId === props.tool.id;
  const title = () =>
    props.tool.shortcut
      ? `${props.tool.label} (${props.tool.shortcut.toUpperCase()})`
      : props.tool.label;
  return (
    <button
      type="button"
      onClick={() => setActiveTool(props.tool.id)}
      title={title()}
      class="relative grid h-10 w-10 cursor-pointer place-items-center rounded transition-colors"
      style={{
        "background-color": active() ? "var(--vm-accent)" : "transparent",
        color: active() ? "var(--vm-accent-fg)" : "var(--vm-text-muted)",
      }}
      onMouseEnter={(e) => {
        if (!active()) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
      }}
      onMouseLeave={(e) => {
        if (!active()) e.currentTarget.style.backgroundColor = "transparent";
      }}
    >
      <props.tool.Icon size={16} />
      {props.tool.shortcut ? (
        <span
          class="absolute right-1 bottom-0.5 text-[8px] font-mono"
          style={{ color: active() ? "var(--vm-accent-fg)" : "var(--vm-text-faint)" }}
        >
          {props.tool.shortcut.toUpperCase()}
        </span>
      ) : null}
    </button>
  );
};
