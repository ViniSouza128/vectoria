import { For, Show, createSignal, onCleanup, onMount, type Component } from "solid-js";
import { Check, Pipette, Plus, X } from "lucide-solid";
import type { PaletteEntry } from "~/lib/ipc";
import { ColorPickerPopover } from "~/components/Palette/ColorPickerPopover";
import { hexToRgb, rgbToHex } from "~/lib/color";
import { setEyedropperAdd, setEyedropperReplace, eyedropper } from "~/stores/eyedropperStore";

interface SwatchesProps {
  palette: PaletteEntry[];
  selectedIndex: number | null;
  onSelect: (i: number | null) => void;
  /** Substitui o RGB do swatch in-place (sem re-quantizar). Chamado
   *  pelo editor do popover quando o usuário troca a cor manualmente. */
  onReplaceRgb: (i: number, rgb: [number, number, number]) => void;
  onRemove: (i: number) => void;
  onAddColor: (rgb: [number, number, number], name: string | null) => void;
  canAdd: boolean;
}

const MAX = 32;

const CHECKER_BG =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><rect width='4' height='4' fill='%23ffffff'/><rect x='4' y='4' width='4' height='4' fill='%23ffffff'/><rect x='4' width='4' height='4' fill='%23c4c4c4'/><rect y='4' width='4' height='4' fill='%23c4c4c4'/></svg>\")";

/**
 * Grade de swatches da paleta. Cada bloco é grande o suficiente pra
 * caber um X de remover (canto superior-direito) — o cadeado foi
 * removido a pedido do user; cores travadas viraram conceito invisível.
 * Click no swatch abre um editor flutuante com slider RGB + botão
 * "Pescar do desenho" que ativa o eyedropper global pra trocar essa
 * cor pela do próximo pixel clicado no canvas.
 */
export const Swatches: Component<SwatchesProps> = (props) => {
  return (
    <div class="grid grid-cols-5 gap-2">
      <For each={props.palette}>
        {(entry, i) => (
          <Swatch
            entry={entry}
            index={i()}
            selected={props.selectedIndex === i()}
            onSelect={() => props.onSelect(props.selectedIndex === i() ? null : i())}
            onReplaceRgb={(rgb) => props.onReplaceRgb(i(), rgb)}
            onRemove={() => props.onRemove(i())}
          />
        )}
      </For>
      <Show when={props.canAdd && props.palette.length < MAX}>
        <ColorPickerPopover
          showNameInput
          onAdd={(rgb, name) => props.onAddColor(rgb, name)}
          trigger={(open) => {
            const isAddMode = () => eyedropper().mode === "add";
            const isEyedropperOn = () => eyedropper().mode !== "off";
            return (
              <button
                type="button"
                onClick={() => {
                  // Com conta-gotas ATIVO, o "+" vira o seletor de
                  // alvo do conta-gotas: cada clique no canvas adiciona
                  // uma cor nova (mode = "add"). Sem conta-gotas, abre
                  // o picker tradicional pra escolher cor manualmente.
                  if (isEyedropperOn()) {
                    setEyedropperAdd();
                  } else {
                    open();
                  }
                }}
                title={
                  isEyedropperOn()
                    ? "Conta-gotas modo SOMAR — cada clique no canvas adiciona cor"
                    : "Adicionar cor (escolher via picker / hex / rgb)"
                }
                class="aspect-square grid cursor-pointer place-items-center rounded-md border transition-colors"
                style={{
                  "background-color": isAddMode()
                    ? "var(--vm-warning)"
                    : "var(--vm-surface-2)",
                  "border-color": isAddMode()
                    ? "var(--vm-warning)"
                    : "var(--vm-border-strong)",
                  "border-width": isAddMode() ? "2px" : "1px",
                  color: isAddMode() ? "var(--vm-accent-fg)" : "var(--vm-text-muted)",
                  "box-shadow": isAddMode()
                    ? "0 0 0 3px color-mix(in srgb, var(--vm-warning) 35%, transparent)"
                    : "none",
                }}
              >
                <Plus size={28} />
              </button>
            );
          }}
        />
      </Show>
    </div>
  );
};

const Swatch: Component<{
  entry: PaletteEntry;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onReplaceRgb: (rgb: [number, number, number]) => void;
  onRemove: () => void;
}> = (props) => {
  const isTransparent = () => props.entry.kind === "transparent";
  const css = () => {
    const [r, g, b] = props.entry.rgb;
    return `rgb(${r}, ${g}, ${b})`;
  };
  const hex = () => {
    const [r, g, b] = props.entry.rgb;
    return rgbToHex(r, g, b).toUpperCase();
  };
  const swatchStyle = () => {
    if (isTransparent()) {
      return {
        "background-image": CHECKER_BG,
        "background-size": "14px 14px",
      } as Record<string, string>;
    }
    return { "background-color": css() } as Record<string, string>;
  };

  const [editorOpen, setEditorOpen] = createSignal(false);
  let triggerEl: HTMLDivElement | undefined;

  // Highlight quando esse swatch é o alvo do modo "replace" do
  // conta-gotas — visual feedback de que o próximo clique no canvas
  // vai substituir essa cor.
  const isReplaceTarget = () => {
    const e = eyedropper();
    return e.mode === "replace" && e.replaceIndex === props.index;
  };

  return (
    <div
      ref={triggerEl}
      class="group relative aspect-square cursor-pointer overflow-hidden rounded-md border"
      style={{
        ...swatchStyle(),
        "border-color": isReplaceTarget()
          ? "var(--vm-warning)"
          : props.selected
            ? "var(--vm-accent)"
            : "var(--vm-border-strong)",
        "border-width": props.selected || isReplaceTarget() ? "2px" : "1px",
        "box-shadow": isReplaceTarget()
          ? "0 0 0 3px color-mix(in srgb, var(--vm-warning) 35%, transparent)"
          : props.selected
            ? "0 0 0 2px color-mix(in srgb, var(--vm-accent) 30%, transparent)"
            : "none",
      }}
      onClick={() => {
        // Com conta-gotas ativo, clicar num swatch o torna o ALVO de
        // substituição: o próximo clique no canvas troca essa cor pela
        // do pixel. Sem conta-gotas, o clique abre o editor (RGB + hex)
        // pra escolher a cor manualmente.
        if (eyedropper().mode !== "off") {
          if (!isTransparent()) {
            setEyedropperReplace(props.index);
            props.onSelect();
          }
          return;
        }
        props.onSelect();
        if (!isTransparent()) setEditorOpen(true);
      }}
      title={
        eyedropper().mode !== "off"
          ? isTransparent()
            ? "Transparente não pode ser substituído via conta-gotas"
            : "Clique no canvas pra pescar a cor que vai substituir esse swatch"
          : isTransparent()
            ? "Pintar com Transparente = apagar (clique no X pra remover)"
            : hex()
      }
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          props.onRemove();
        }}
        class="absolute right-1 top-1 grid h-6 w-6 cursor-pointer place-items-center rounded opacity-0 transition-opacity group-hover:opacity-100"
        style={{ "background-color": "rgba(0, 0, 0, 0.6)", color: "white" }}
        title="Remover cor"
      >
        <X size={13} />
      </button>
      <Show when={editorOpen() && !isTransparent()}>
        <SwatchEditor
          anchor={triggerEl ?? null}
          hex={hex()}
          onChange={(rgb) => props.onReplaceRgb(rgb)}
          onPickFromImage={() => {
            setEyedropperReplace(props.index);
            setEditorOpen(false);
          }}
          onClose={() => setEditorOpen(false)}
        />
      </Show>
    </div>
  );
};

/**
 * Popover de edição flutuante. Diferente do ColorPickerPopover
 * original (que abria com `position: absolute` e saía da tela quando
 * o trigger ficava na borda direita), aqui posicionamos com
 * `position: fixed` calculado a partir do bounding rect do anchor:
 * o popover sempre fica dentro do viewport (com 8 px de margem),
 * flippando pro lado esquerdo se não couber à direita.
 */
const SwatchEditor: Component<{
  anchor: HTMLElement | null;
  hex: string;
  onChange: (rgb: [number, number, number]) => void;
  onPickFromImage: () => void;
  onClose: () => void;
}> = (props) => {
  const [hex, setHex] = createSignal(props.hex);
  let popoverEl: HTMLDivElement | undefined;
  const [pos, setPos] = createSignal({ left: 0, top: 0 });

  const place = () => {
    const a = props.anchor;
    const p = popoverEl;
    if (!a || !p) return;
    const ar = a.getBoundingClientRect();
    const pw = p.offsetWidth || 240;
    const ph = p.offsetHeight || 180;
    const margin = 8;
    // Tenta abrir à direita do swatch. Se passar do viewport, flippa
    // pra esquerda. Idem pra cima/baixo.
    let left = ar.right + margin;
    if (left + pw > window.innerWidth - margin) {
      left = ar.left - pw - margin;
    }
    if (left < margin) left = margin;
    let top = ar.top;
    if (top + ph > window.innerHeight - margin) {
      top = window.innerHeight - ph - margin;
    }
    if (top < margin) top = margin;
    setPos({ left, top });
  };

  const onDocPointer = (e: PointerEvent) => {
    if (!popoverEl) return;
    if (!popoverEl.contains(e.target as Node) && !props.anchor?.contains(e.target as Node)) {
      props.onClose();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") props.onClose();
  };

  onMount(() => {
    queueMicrotask(place);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", onDocPointer, true);
    window.addEventListener("keydown", onKey);
  });
  onCleanup(() => {
    window.removeEventListener("resize", place);
    document.removeEventListener("pointerdown", onDocPointer, true);
    window.removeEventListener("keydown", onKey);
  });

  const applyHex = (v: string) => {
    let s = v.trim();
    if (!s.startsWith("#")) s = `#${s}`;
    setHex(s);
    const rgb = hexToRgb(s);
    if (rgb) props.onChange(rgb);
  };

  return (
    <div
      ref={popoverEl}
      onClick={(e) => e.stopPropagation()}
      class="fixed z-[200] w-56 rounded-lg border p-3 shadow-md"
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
          onInput={(e) => applyHex(e.currentTarget.value)}
          class="h-9 w-12 cursor-pointer rounded border"
          style={{ "border-color": "var(--vm-border-strong)" }}
        />
        <input
          type="text"
          value={hex()}
          onInput={(e) => applyHex(e.currentTarget.value)}
          spellcheck={false}
          class="h-9 flex-1 rounded border px-2 font-mono text-xs"
          style={{
            "background-color": "var(--vm-surface-2)",
            "border-color": "var(--vm-border)",
            color: "var(--vm-text)",
          }}
        />
      </div>
      <button
        type="button"
        onClick={props.onPickFromImage}
        class="mt-2 flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded border text-xs"
        style={{
          "background-color": "var(--vm-surface-2)",
          "border-color": "var(--vm-border)",
          color: "var(--vm-text)",
        }}
        title="Próximo clique na imagem substitui essa cor pela cor do pixel"
      >
        <Pipette size={12} />
        Pescar do desenho
      </button>
      <div class="mt-2 flex justify-end gap-1.5">
        <button
          type="button"
          onClick={props.onClose}
          class="flex h-7 cursor-pointer items-center gap-1 rounded px-2 text-xs font-medium"
          style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
        >
          <Check size={11} />
          Pronto
        </button>
      </div>
    </div>
  );
};
