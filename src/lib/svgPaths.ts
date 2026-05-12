/**
 * Light SVG `<path>` scanner. Mirrors `core::vector::extract_paths` so
 * frontend (overlay rendering, selection) and backend (hit-test,
 * remove) agree on path enumeration order.
 *
 * Only handles the SVG shape `core::tracing::vectorize*` actually
 * produces: one root `<svg>` with self-closing `<path d="…" fill="#…">`
 * children. No groups, no transforms, no comments inside elements.
 */

export interface ParsedPath {
  id: number;
  d: string;
  fill: string;
  /** Raw `<path …/>` element so an overlay can re-emit it verbatim. */
  original: string;
}

const PATH_RE = /<path\b([^/]*?)\/>/g;

export function parsePaths(svg: string): ParsedPath[] {
  const out: ParsedPath[] = [];
  PATH_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  let id = 0;
  while ((m = PATH_RE.exec(svg)) !== null) {
    const attrs = m[1] ?? "";
    const d = attr(attrs, "d");
    const fill = attr(attrs, "fill");
    if (d) {
      out.push({ id: id++, d, fill: fill ?? "", original: m[0] });
    }
  }
  return out;
}

function attr(src: string, name: string): string | null {
  const re = new RegExp(`\\b${name}="([^"]*)"`);
  const m = re.exec(src);
  return m ? (m[1] ?? null) : null;
}

export interface ViewBox {
  width: number;
  height: number;
}

const VIEWBOX_RE = /viewBox="([^"]+)"/;

export function viewBoxOf(svg: string): ViewBox | null {
  const m = VIEWBOX_RE.exec(svg);
  if (!m) return null;
  const parts = (m[1] ?? "").trim().split(/\s+/);
  if (parts.length < 4) return null;
  const w = parseFloat(parts[2] ?? "0");
  const h = parseFloat(parts[3] ?? "0");
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { width: w, height: h };
}

/** Group palette-distinct fill colours that the document actually uses,
 *  preserving document order. */
export function distinctFills(svg: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parsePaths(svg)) {
    const f = p.fill.trim().toUpperCase();
    if (!f || seen.has(f)) continue;
    seen.add(f);
    out.push(f);
  }
  return out;
}
