import { save as saveDialog, open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  ipc,
  type ProjectManifest,
  type ProjectStateDto,
  type SegmentationResult,
} from "~/lib/ipc";
import { project, setProject } from "~/stores/projectStore";
import { uiStore, setUiStore, type WizardPage } from "~/stores/uiStore";

/**
 * Persistence orchestration for `.vmproj` files. Single source of truth
 * for the projectStore ↔ disk round-trip — pages and shortcut handlers
 * call `saveProject()` / `openProject()` and never reach for the IPC
 * directly.
 */

const VMPROJ_FILTER = { name: "Vectoria Project", extensions: ["vmproj"] };

export class NoSourceError extends Error {
  constructor() {
    super("Load an image first — there's nothing to save yet.");
    this.name = "NoSourceError";
  }
}

export async function saveProject(forceDialog = false): Promise<string | null> {
  if (!project.source.path) throw new NoSourceError();

  let target = project.path;
  if (forceDialog || !target) {
    const defaultPath = suggestDefaultPath(project.source.path);
    const picked = await saveDialog({
      defaultPath,
      filters: [VMPROJ_FILTER],
    });
    if (typeof picked !== "string") return null;
    target = picked;
  }

  const dto = buildDto();
  await ipc.saveProject(target, dto);
  setProject("path", target);
  setProject("manifest", dto.manifest);
  setProject("dirty", false);
  return target;
}

export async function openProject(): Promise<string | null> {
  const picked = await openDialog({
    multiple: false,
    filters: [VMPROJ_FILTER],
  });
  if (typeof picked !== "string") return null;
  const dto = await ipc.loadProject(picked);
  hydrateFromDto(dto, picked);
  return picked;
}

function buildDto(): ProjectStateDto {
  const sourcePath = project.source.path!;
  const now = new Date().toISOString();
  const existing = project.manifest;
  const filename = basename(sourcePath);
  const manifest: ProjectManifest = {
    schema: 1,
    id: existing?.id ?? makeId(),
    name: existing?.name ?? stripExt(filename),
    createdAt: existing?.createdAt ?? now,
    modifiedAt: now,
    appVersion: existing?.appVersion ?? "0.1.0",
    source: {
      filename,
      width: project.source.width,
      height: project.source.height,
      format: extLower(filename) || "png",
    },
    lastPage: uiStore.currentPage,
  };
  return {
    manifest,
    sourcePath,
    palette: project.palette.map((p) => ({ ...p })),
    segmentation: project.segmentation
      ? {
          width: project.segmentation.width,
          height: project.segmentation.height,
          regionCount: project.segmentation.region_count,
          rleBytes: Array.from(project.segmentation.rle_bytes),
        }
      : null,
    svg: project.svg ?? null,
    layers: {
      layers: project.layerStack.layers.map((l) => ({ ...l })),
      activeId: project.layerStack.activeId,
    },
    paletteUi: project.paletteUi,
    segmentationUi: project.segmentationUi,
    smoothingUi: project.smoothingUi,
  };
}

function hydrateFromDto(dto: ProjectStateDto, projectPath: string) {
  setProject("path", projectPath);
  setProject("manifest", dto.manifest);
  setProject("source", {
    path: dto.sourcePath,
    width: dto.manifest.source.width,
    height: dto.manifest.source.height,
  });
  setProject("palette", dto.palette);
  setProject(
    "segmentation",
    dto.segmentation ? rehydrateSegmentation(dto.segmentation) : null,
  );
  setProject("svg", dto.svg);
  setProject(
    "vector",
    dto.svg ? { svg: dto.svg, anchorCount: 0, pathCount: 0, elapsedMs: 0 } : null,
  );
  if (dto.paletteUi) setProject("paletteUi", dto.paletteUi as never);
  if (dto.segmentationUi) setProject("segmentationUi", dto.segmentationUi as never);
  if (dto.smoothingUi) setProject("smoothingUi", dto.smoothingUi as never);
  setProject("layerStack", dto.layers ?? { layers: [], activeId: null });
  setProject("dirty", false);

  if (isValidPage(dto.manifest.lastPage)) {
    setUiStore("currentPage", dto.manifest.lastPage);
  } else {
    setUiStore("currentPage", "load-image");
  }
}

function rehydrateSegmentation(dto: NonNullable<ProjectStateDto["segmentation"]>): SegmentationResult {
  return {
    width: dto.width,
    height: dto.height,
    region_count: dto.regionCount,
    rle_bytes: Uint8Array.from(dto.rleBytes),
    // Heatmap isn't persisted — user can re-run segmentation if they want it.
    heatmap_png: new Uint8Array(),
    elapsed_ms: 0,
    stage_ms: {
      decode_ms: 0,
      assign_ms: 0,
      cc1_ms: 0,
      aa_ms: 0,
      cc2_ms: 0,
      rle_ms: 0,
      heatmap_ms: 0,
    },
  };
}

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").toUpperCase();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function suggestDefaultPath(sourcePath: string): string {
  const base = basename(sourcePath);
  return stripExt(base) + ".vmproj";
}

function basename(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(i + 1) : p;
}

function stripExt(p: string): string {
  const i = p.lastIndexOf(".");
  return i > 0 ? p.slice(0, i) : p;
}

function extLower(p: string): string {
  const i = p.lastIndexOf(".");
  return i > 0 ? p.slice(i + 1).toLowerCase() : "";
}

const VALID_PAGES: ReadonlyArray<WizardPage> = [
  "load-image",
  "wizard-mode",
  "palette-selection",
  "image-segmentation",
  "edit-segmentation",
  "path-smoothing",
  "remove-background",
  "export-result",
  "vector-editor",
  "settings",
];

function isValidPage(s: string): s is WizardPage {
  return (VALID_PAGES as readonly string[]).includes(s);
}
