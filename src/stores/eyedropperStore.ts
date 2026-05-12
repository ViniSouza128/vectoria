import { createSignal } from "solid-js";

/**
 * Modo global do conta-gotas da Paleta. Três estados:
 *
 *   - `off`      — clicar no canvas faz nada (default)
 *   - `add`      — cada clique adiciona uma cor nova à paleta
 *   - `replace`  — próximo clique substitui o swatch de índice `replaceIndex`;
 *                  ao terminar volta pra `off`
 *
 * Vive num signal solto porque várias páginas leem o estado
 * (BitmapCanvas pra capturar o clique, PaletteSelection pra
 * roteá-lo, Swatches pra mostrar feedback visual).
 */

export type EyedropperMode = "off" | "add" | "replace";

interface State {
  mode: EyedropperMode;
  /** Só usado quando `mode === "replace"`. */
  replaceIndex: number | null;
}

const [eyedropper, setEyedropperState] = createSignal<State>({
  mode: "off",
  replaceIndex: null,
});

export { eyedropper };

export function setEyedropperOff() {
  setEyedropperState({ mode: "off", replaceIndex: null });
}

export function setEyedropperAdd() {
  setEyedropperState((s) =>
    s.mode === "add" ? { mode: "off", replaceIndex: null } : { mode: "add", replaceIndex: null },
  );
}

export function setEyedropperReplace(idx: number) {
  setEyedropperState({ mode: "replace", replaceIndex: idx });
}

/** Cursor sugerido pro container do canvas quando o modo está ativo. */
export function eyedropperCursor(base: string = "default"): string {
  return eyedropper().mode === "off" ? base : "crosshair";
}
