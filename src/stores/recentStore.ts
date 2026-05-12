import { createStore } from "solid-js/store";
import { ipc, type Recents } from "~/lib/ipc";

const [recents, setRecents] = createStore<Recents>({ files: [], folders: [] });

let loaded = false;

export async function loadRecents() {
  if (loaded) return;
  try {
    const r = await ipc.getRecents();
    setRecents(r);
  } catch {
    /* leave defaults */
  } finally {
    loaded = true;
  }
}

export async function refreshRecents() {
  setRecents(await ipc.getRecents());
}

export async function removeRecent(path: string) {
  setRecents(await ipc.removeRecent(path));
}

export async function clearRecents() {
  setRecents(await ipc.clearRecents());
}

export { recents };
