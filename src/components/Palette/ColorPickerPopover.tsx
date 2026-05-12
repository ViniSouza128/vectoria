import {
  Show,
  createSignal,
  onCleanup,
  onMount,
  type Component,
  type JSX,
} from "solid-js";
import { Check, Plus, X } from "lucide-solid";
import { hexToRgb, rgbToHex } from "~/lib/color";

interface Props {
  /** Initial colour the picker opens with. */
  initial?: string;
  /** Optional name passed back alongside the colour. */
  showNameInput?: boolean;
  onAdd: (rgb: [number, number, number], name: string | null) => void;
  onCancel?: () => void;
  /** Render target — the trigger button. The popover anchors below it. */
  trigger: (open: () => void) => JSX.Element;
}

/**
 * Tiny add-a-colour popover. Uses the native `<input type="color">`
 * for the OS picker (HSV on Windows) and adds a hex text field so
 * users can paste a value directly. See `docs/DECISIONS.md#035` for
 * why we don't use Kobalte's ColorPicker (not yet in 0.13).
 */
export const ColorPickerPopover: Component<Props> = (props) => {
  const [open, setOpen] = createSignal(false);
  const [hex, setHex] = createSignal(props.initial ?? "#888888");
  const [name, setName] = createSignal("");
  const [err, setErr] = createSignal<string | null>(null);
  const [pos, setPos] = createSignal({ left: 0, top: 0 });
  let containerRef: HTMLDivElement | undefined;
  let popoverRef: HTMLDivElement | undefined;

  // Popover usa position:fixed e é clampado ao viewport (com 8 px de
  // margem) flippando pro lado esquerdo / topo se não couber. Sem isso,
  // ele saía do monitor quando o trigger ficava na borda direita do
  // painel da paleta.
  const place = () => {
    if (!containerRef || !popoverRef) return;
    const tr = containerRef.getBoundingClientRect();
    const pw = popoverRef.offsetWidth || 240;
    const ph = popoverRef.offsetHeight || 200;
    const margin = 8;
    let left = tr.left;
    if (left + pw > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - pw - margin);
    }
    let top = tr.bottom + 4;
    if (top + ph > window.innerHeight - margin) {
      top = Math.max(margin, tr.top - ph - 4);
    }
    setPos({ left, top });
  };

  const onDocPointer = (e: PointerEvent) => {
    if (!open()) return;
    const target = e.target as Node;
    if (containerRef?.contains(target)) return;
    if (popoverRef?.contains(target)) return;
    close();
  };
  const onWinChange = () => {
    if (open()) queueMicrotask(place);
  };
  onMount(() => {
    document.addEventListener("pointerdown", onDocPointer, true);
    window.addEventListener("resize", onWinChange);
    window.addEventListener("scroll", onWinChange, true);
  });
  onCleanup(() => {
    document.removeEventListener("pointerdown", onDocPointer, true);
    window.removeEventListener("resize", onWinChange);
    window.removeEventListener("scroll", onWinChange, true);
  });

  const close = () => {
    setOpen(false);
    setErr(null);
    props.onCancel?.();
  };

  const submit = () => {
    const rgb = hexToRgb(hex());
    if (!rgb) {
      setErr("Invalid hex — use #RRGGBB.");
      return;
    }
    props.onAdd(rgb, name().trim() ? name().trim() : null);
    setName("");
    setOpen(false);
    setErr(null);
  };

  return (
    <div ref={containerRef} class="relative">
      {props.trigger(() => {
        setOpen(true);
        queueMicrotask(place);
      })}
      <Show when={open()}>
        <div
          ref={popoverRef}
          class="fixed z-[200] w-60 rounded-lg border p-3 shadow-md"
          style={{
            left: `${pos().left}px`,
            top: `${pos().top}px`,
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            "box-shadow": "var(--vm-shadow)",
          }}
        >
          <div class="flex items-center gap-2">
            <input
              type="color"
              value={hex()}
              onInput={(e) => {
                setHex(e.currentTarget.value.toUpperCase());
                setErr(null);
              }}
              class="h-9 w-12 cursor-pointer rounded border"
              style={{ "border-color": "var(--vm-border-strong)" }}
            />
            <input
              type="text"
              value={hex()}
              onInput={(e) => {
                let v = e.currentTarget.value.trim();
                if (!v.startsWith("#")) v = `#${v}`;
                setHex(v);
                const rgb = hexToRgb(v);
                if (rgb) setErr(null);
              }}
              onBlur={(e) => {
                const rgb = hexToRgb(e.currentTarget.value);
                if (rgb) setHex(rgbToHex(rgb[0], rgb[1], rgb[2]));
              }}
              spellcheck={false}
              class="h-9 flex-1 rounded border px-2 font-mono text-xs"
              style={{
                "background-color": "var(--vm-surface-2)",
                "border-color": "var(--vm-border)",
                color: "var(--vm-text)",
              }}
            />
          </div>

          <Show when={props.showNameInput}>
            <input
              type="text"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
              placeholder="Name (optional)"
              class="mt-2 h-8 w-full rounded border px-2 text-xs"
              style={{
                "background-color": "var(--vm-surface-2)",
                "border-color": "var(--vm-border)",
                color: "var(--vm-text)",
              }}
            />
          </Show>

          <Show when={err()}>
            <div class="mt-2 text-[11px]" style={{ color: "var(--vm-danger)" }}>
              {err()}
            </div>
          </Show>

          <div class="mt-3 flex justify-end gap-1.5">
            <button
              type="button"
              onClick={close}
              class="flex h-7 cursor-pointer items-center gap-1 rounded border px-2 text-xs"
              style={{
                "background-color": "var(--vm-surface)",
                "border-color": "var(--vm-border)",
                color: "var(--vm-text-muted)",
              }}
            >
              <X size={11} />
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              class="flex h-7 cursor-pointer items-center gap-1 rounded px-2 text-xs font-medium"
              style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
            >
              <Check size={11} />
              Add
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
};

/** Trigger pill used by both PaletteSelection and Edit-Segmentation
 *  Properties panel. Solid icon + label, blends with the surrounding
 *  panel chrome. */
export const AddColorTrigger: Component<{ onClick: () => void; compact?: boolean }> = (
  props,
) => (
  <button
    type="button"
    onClick={props.onClick}
    class="flex h-7 cursor-pointer items-center justify-center gap-1 rounded border text-[11px]"
    style={{
      "background-color": "var(--vm-surface)",
      "border-color": "var(--vm-border)",
      color: "var(--vm-text)",
    }}
    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface)")}
  >
    <Plus size={11} />
    <Show when={!props.compact}>Add color…</Show>
  </button>
);
