import { uiStore, setUiStore } from "~/stores/uiStore";

export type ThemeMode = "light" | "dark" | "auto";

function resolve(mode: ThemeMode): "light" | "dark" {
  if (mode !== "auto") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(mode: ThemeMode) {
  const resolved = resolve(mode);
  document.documentElement.dataset.theme = resolved;
  setUiStore("themeResolved", resolved);
}

export function watchSystemTheme(): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => {
    if (uiStore.theme === "auto") applyTheme("auto");
  };
  mq.addEventListener("change", handler);
  return () => mq.removeEventListener("change", handler);
}
