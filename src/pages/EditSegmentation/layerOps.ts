import { project, setProject, type Layer } from "~/stores/projectStore";

/** Helpers that mutate `projectStore.layerStack`. Pulled out of the
 *  page component so the JSX file stays under the 500-line cap. */

function mintId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").toUpperCase();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ensureBaseLayers() {
  if (project.layerStack.layers.length > 0) return;
  const segId = mintId();
  const editsId = mintId();
  const base: Layer[] = [
    {
      id: segId,
      name: "Segmentation",
      visible: true,
      locked: false,
      opacity: 1,
      blend: "normal",
      kind: "segmentation",
    },
    {
      id: editsId,
      name: "User Edits",
      visible: true,
      locked: false,
      opacity: 1,
      blend: "normal",
      kind: "user-edits",
    },
  ];
  setProject("layerStack", { layers: base, activeId: editsId });
  setProject("dirty", true);
}

export function addLayer() {
  const id = mintId();
  const n = project.layerStack.layers.length + 1;
  const layer: Layer = {
    id,
    name: `Layer ${n}`,
    visible: true,
    locked: false,
    opacity: 1,
    blend: "normal",
    kind: "custom",
  };
  setProject("layerStack", "layers", (ls) => [...ls, layer]);
  setProject("layerStack", "activeId", id);
  setProject("dirty", true);
}

export function duplicateLayer(id: string) {
  const idx = project.layerStack.layers.findIndex((l) => l.id === id);
  if (idx < 0) return;
  const source = project.layerStack.layers[idx]!;
  const clone: Layer = { ...source, id: mintId(), name: `${source.name} copy` };
  setProject("layerStack", "layers", (ls) => {
    const next = [...ls];
    next.splice(idx + 1, 0, clone);
    return next;
  });
  setProject("layerStack", "activeId", clone.id);
  setProject("dirty", true);
}

export function mergeDown(id: string) {
  const idx = project.layerStack.layers.findIndex((l) => l.id === id);
  if (idx <= 0) return;
  const upper = project.layerStack.layers[idx]!;
  const below = project.layerStack.layers[idx - 1]!;
  setProject("layerStack", "layers", (ls) => {
    const next = [...ls];
    next.splice(idx, 1);
    next[idx - 1] = { ...below, name: `${below.name} + ${upper.name}` };
    return next;
  });
  setProject("layerStack", "activeId", below.id);
  setProject("dirty", true);
}

export function deleteLayer(id: string) {
  if (project.layerStack.layers.length <= 1) return;
  const idx = project.layerStack.layers.findIndex((l) => l.id === id);
  if (idx < 0) return;
  setProject("layerStack", "layers", (ls) => ls.filter((l) => l.id !== id));
  setProject("layerStack", "activeId", (cur) =>
    cur === id ? project.layerStack.layers[Math.max(0, idx - 1)]?.id ?? null : cur,
  );
  setProject("dirty", true);
}

export function reorderLayer(fromId: string, toId: string) {
  const layers = project.layerStack.layers;
  const fromIdx = layers.findIndex((l) => l.id === fromId);
  const toIdx = layers.findIndex((l) => l.id === toId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
  setProject("layerStack", "layers", (ls) => {
    const next = [...ls];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved!);
    return next;
  });
  setProject("dirty", true);
}
