import { type Component } from "solid-js";
import { Construction } from "lucide-solid";

export const Placeholder: Component<{ title: string; subtitle?: string }> = (props) => {
  return (
    <div class="grid h-full w-full place-items-center">
      <div
        class="flex flex-col items-center gap-3 rounded-lg border px-8 py-7 text-center"
        style={{
          "background-color": "var(--vm-surface)",
          "border-color": "var(--vm-border)",
          "box-shadow": "var(--vm-shadow)",
        }}
      >
        <Construction size={32} style={{ color: "var(--vm-text-faint)" }} />
        <h2 class="text-base font-semibold">{props.title}</h2>
        {props.subtitle ? (
          <p class="text-xs" style={{ color: "var(--vm-text-muted)" }}>
            {props.subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
};
