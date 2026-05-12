/**
 * Filename template renderer. Substitutes `{name}`, `{name_no_ext}`,
 * `{date}`, `{w}x{h}`, `{format}`, `{preset}` and sanitises the
 * result so it's safe to write on Windows (no `:/\*?<>|`).
 *
 * The `.<format>` extension is *not* appended automatically — every
 * known placeholder is templated, and callers concat `.{kind}` only
 * when the template didn't already include `{format}` as a suffix.
 * That last step is left to `applyExtension` so the call site is
 * explicit about what extension lands.
 */

export interface TemplateInput {
  /** Basename of the source file with extension (e.g. `logo.png`).
   *  May be empty if the project was started from a blank canvas. */
  sourceFilename: string;
  /** Target format extension without the dot (e.g. `svg`, `png`). */
  formatExt: string;
  /** Width × height of the rendered output in pixels (rasters only;
   *  vector formats pass the artboard W/H so `{w}x{h}` is still
   *  meaningful). */
  width: number;
  height: number;
  presetName: string;
  /** Optional fixed date — useful for tests; defaults to "now". */
  now?: Date;
}

export function renderTemplate(template: string, input: TemplateInput): string {
  const name = input.sourceFilename || "untitled";
  const nameNoExt = stripExt(name);
  const now = input.now ?? new Date();
  const date = formatDate(now);
  const rendered = template
    .replaceAll("{name_no_ext}", nameNoExt)
    .replaceAll("{name}", name)
    .replaceAll("{date}", date)
    .replaceAll("{w}", String(input.width))
    .replaceAll("{h}", String(input.height))
    .replaceAll("{w}x{h}", `${input.width}x${input.height}`)
    .replaceAll("{format}", input.formatExt)
    .replaceAll("{preset}", input.presetName);
  return sanitise(rendered);
}

/** Add the `.<ext>` suffix iff the template result doesn't already
 *  end in that extension. Lets the user spell out the extension via
 *  `{format}` in the template or leave it implicit. */
export function applyExtension(rendered: string, ext: string): string {
  const lower = rendered.toLowerCase();
  const suffix = "." + ext.toLowerCase();
  if (lower.endsWith(suffix)) return rendered;
  return rendered + suffix;
}

function stripExt(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(0, i) : name;
}

function formatDate(d: Date): string {
  // ISO date (YYYY-MM-DD) — sorts well in folder listings.
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function sanitise(s: string): string {
  // Strip Windows-reserved chars and control codes. Replace with
  // single underscores so we don't accidentally collapse separators
  // the user inserted in the template.
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim();
}
