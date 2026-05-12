import { For, Show, type Component, type JSX } from "solid-js";

/** Section heading + optional helper text, used by every tab so the
 *  layout stays uniform. */
export const Section: Component<{ title: string; hint?: string; children: JSX.Element }> = (props) => (
  <section class="mb-6 flex flex-col gap-2">
    <header>
      <h2 class="text-[12px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text)" }}>
        {props.title}
      </h2>
      <Show when={props.hint}>
        <p class="mt-0.5 text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
          {props.hint}
        </p>
      </Show>
    </header>
    <div class="flex flex-col gap-2.5">{props.children}</div>
  </section>
);

/** One label-on-the-left, control-on-the-right row. */
export const Row: Component<{ label: string; hint?: string; children: JSX.Element }> = (props) => (
  <label class="flex items-center justify-between gap-4 text-[12px]">
    <span class="flex flex-col">
      <span style={{ color: "var(--vm-text)" }}>{props.label}</span>
      <Show when={props.hint}>
        <span class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
          {props.hint}
        </span>
      </Show>
    </span>
    <span class="flex shrink-0 items-center gap-2">{props.children}</span>
  </label>
);

export const Toggle: Component<{ checked: boolean; onChange: (v: boolean) => void }> = (props) => (
  <input
    type="checkbox"
    checked={props.checked}
    onChange={(e) => props.onChange(e.currentTarget.checked)}
    class="h-4 w-4 cursor-pointer"
  />
);

export const Select: Component<{
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}> = (props) => (
  <select
    value={props.value}
    onChange={(e) => props.onChange(e.currentTarget.value)}
    class="h-7 rounded border px-2 text-[12px]"
    style={{
      "background-color": "var(--vm-surface-2)",
      "border-color": "var(--vm-border)",
      color: "var(--vm-text)",
    }}
  >
    <For each={props.options}>{(o) => <option value={o.value}>{o.label}</option>}</For>
  </select>
);

export const NumberInput: Component<{
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}> = (props) => (
  <input
    type="number"
    value={props.value}
    min={props.min}
    max={props.max}
    step={props.step}
    onInput={(e) => {
      const n = parseFloat(e.currentTarget.value);
      if (!Number.isNaN(n)) props.onChange(n);
    }}
    class="h-7 w-24 rounded border px-2 text-[12px] tabular-nums"
    style={{
      "background-color": "var(--vm-surface-2)",
      "border-color": "var(--vm-border)",
      color: "var(--vm-text)",
    }}
  />
);

export const Slider: Component<{
  min: number;
  max: number;
  step?: number;
  value: number;
  unit?: string;
  onInput: (v: number) => void;
}> = (props) => (
  <span class="flex items-center gap-2">
    <input
      type="range"
      min={props.min}
      max={props.max}
      step={props.step ?? 1}
      value={props.value}
      onInput={(e) => props.onInput(parseFloat(e.currentTarget.value))}
      class="w-48 cursor-pointer"
    />
    <span class="w-16 text-right text-[12px] tabular-nums" style={{ color: "var(--vm-text)" }}>
      {Number.isInteger(props.step ?? 1) ? props.value : props.value.toFixed(1)} {props.unit ?? ""}
    </span>
  </span>
);

export const Button: Component<{
  onClick: () => void;
  label: string;
  kind?: "primary" | "ghost" | "danger";
  disabled?: boolean;
}> = (props) => {
  const kind = () => props.kind ?? "ghost";
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      class="flex h-7 cursor-pointer items-center gap-1.5 rounded border px-3 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
      style={{
        "background-color":
          kind() === "primary"
            ? "var(--vm-accent)"
            : kind() === "danger"
              ? "var(--vm-danger)"
              : "var(--vm-surface)",
        "border-color":
          kind() === "primary"
            ? "var(--vm-accent)"
            : kind() === "danger"
              ? "var(--vm-danger)"
              : "var(--vm-border)",
        color:
          kind() === "primary"
            ? "var(--vm-accent-fg)"
            : kind() === "danger"
              ? "var(--vm-accent-fg)"
              : "var(--vm-text)",
      }}
    >
      {props.label}
    </button>
  );
};
