import { createStore } from "solid-js/store";
import type { ThemeMode } from "~/theme/applyTheme";

export type WizardPage =
  | "load-image"
  | "wizard-mode"
  | "palette-selection"
  | "image-segmentation"
  | "edit-segmentation"
  | "path-smoothing"
  | "remove-background"
  | "export-result"
  | "vector-editor"
  | "batch-processing"
  | "settings";

export interface UiState {
  /** Theme picked by the user. `auto` follows the OS. */
  theme: ThemeMode;
  /** Resolved theme — `light` or `dark`, never `auto`. */
  themeResolved: "light" | "dark";
  /** Current wizard step / page. */
  currentPage: WizardPage;
  /** Whether the right-hand help panel is open. */
  helpOpen: boolean;
}

const [uiStore, setUiStore] = createStore<UiState>({
  theme: "auto",
  themeResolved: "light",
  currentPage: "load-image",
  helpOpen: false,
});

export { uiStore, setUiStore };
