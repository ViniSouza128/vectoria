import { ipc, type ExportResult } from "~/lib/ipc";
import {
  type ExportPreset,
  type FormatKind,
  makeExportFormat,
  resolveRasterSize,
} from "~/stores/exportPresetsStore";
import { applyExtension, renderTemplate } from "~/lib/exportTemplate";

/**
 * Orchestrates the "Export with Preset" flow. For every (format ×
 * folder) pair we render the filename from the preset template, build
 * the `ExportFormat` payload, and call `ipc.exportTo`. Failures on
 * individual writes don't abort the run — the caller gets a per-pair
 * result list so the UI can surface partial successes.
 */

export interface ExportRunInput {
  svg: string;
  sourceWidth: number;
  sourceHeight: number;
  /** Filename to plug into `{name}` / `{name_no_ext}`. */
  sourceFilename: string;
  preset: ExportPreset;
}

export interface ExportRunEntry {
  format: FormatKind;
  folder: string;
  targetPath: string;
  /** Set on success. */
  result?: ExportResult;
  /** Set on failure — `error.message` for human display. */
  error?: string;
}

export interface ExportRunReport {
  entries: ExportRunEntry[];
  successes: number;
  failures: number;
  totalBytes: number;
}

export async function runPresetExport(input: ExportRunInput): Promise<ExportRunReport> {
  const { preset } = input;
  const folders = preset.folders.length > 0 ? preset.folders : [""]; // empty = Save-As prompt per format (caller branches)
  const size = resolveRasterSize(preset.resolution, input.sourceWidth, input.sourceHeight);
  const entries: ExportRunEntry[] = [];
  for (const folder of folders) {
    for (const format of preset.formats) {
      const filename = renderFilename({
        template: preset.filenameTemplate,
        sourceFilename: input.sourceFilename,
        format,
        size,
        presetName: preset.name,
      });
      const targetPath = joinPath(folder, filename);
      const formatPayload = makeExportFormat(format, preset.opts[format] ?? {}, size);
      try {
        const result = await ipc.exportTo(input.svg, formatPayload, targetPath);
        entries.push({ format, folder, targetPath, result });
      } catch (e) {
        entries.push({
          format,
          folder,
          targetPath,
          error: (e as { message?: string })?.message ?? String(e),
        });
      }
    }
  }
  const successes = entries.filter((e) => e.result).length;
  const failures = entries.length - successes;
  const totalBytes = entries.reduce((n, e) => n + (e.result?.bytesWritten ?? 0), 0);
  return { entries, successes, failures, totalBytes };
}

/** Public helper so the page can render the same preview the runner
 *  would use, without firing an export. */
export function renderFilename(args: {
  template: string;
  sourceFilename: string;
  format: FormatKind;
  size: { width: number; height: number };
  presetName: string;
}): string {
  const rendered = renderTemplate(args.template, {
    sourceFilename: args.sourceFilename,
    formatExt: args.format,
    width: args.size.width,
    height: args.size.height,
    presetName: args.presetName,
  });
  return applyExtension(rendered, args.format);
}

function joinPath(folder: string, filename: string): string {
  if (!folder) return filename;
  const sep = folder.includes("\\") ? "\\" : "/";
  const trimmed = folder.endsWith(sep) ? folder.slice(0, -1) : folder;
  return trimmed + sep + filename;
}
