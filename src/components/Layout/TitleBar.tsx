import { type Component } from "solid-js";

/**
 * Custom in-app title row. Tauri provides the native window chrome
 * (Min/Max/Close) on the right; this is the inner brand row. Phase 6
 * may replace this with a fully custom title bar (decorations: false +
 * draggable region) if we want a tighter Win11 look.
 */
export const TitleBar: Component = () => {
  return (
    <div
      class="vm-titlebar flex h-9 shrink-0 items-center gap-3 border-b px-4 select-none"
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
      }}
    >
      <div class="flex items-center gap-2">
        <div
          class="grid h-5 w-5 place-items-center rounded"
          style={{
            background:
              "linear-gradient(135deg, var(--vm-accent), color-mix(in srgb, var(--vm-accent) 60%, transparent))",
            color: "var(--vm-accent-fg)",
            "font-weight": "700",
            "font-size": "11px",
          }}
        >
          V
        </div>
        <span class="text-[13px] font-semibold tracking-tight">Vectoria</span>
      </div>
      <div class="flex-1" />
      <span class="text-xs" style={{ color: "var(--vm-text-faint)" }}>
        v0.1.0
      </span>
    </div>
  );
};
