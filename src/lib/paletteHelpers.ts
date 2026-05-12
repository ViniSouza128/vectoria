import type { PaletteEntry } from "~/lib/ipc";
import { rgbToLab } from "~/lib/color";

/** Sentinel u8 written into the dense edit grid for transparent pixels.
 *  Mirrors `core::segmentation::region_growing::TRANSPARENT`. */
export const TRANSPARENT_LABEL = 255;

/** A canonical Transparent palette entry. Its `rgb`/`lab` fields are
 *  meaningless and never read — the renderer keys off `kind` only. */
export function transparentEntry(): PaletteEntry {
  return {
    rgb: [0, 0, 0],
    lab: [0, 0, 0],
    locked: true,
    name: "Transparent",
    kind: "transparent",
  };
}

/** Append a Transparent entry to a palette if it doesn't already
 *  contain one. Idempotent — safe to call on a round-tripped palette. */
export function withTransparent(p: PaletteEntry[]): PaletteEntry[] {
  if (p.some((e) => e.kind === "transparent")) return p;
  return [...p, transparentEntry()];
}

/** Build a fresh solid PaletteEntry from an sRGB byte triple. */
export function makeSolid(
  rgb: [number, number, number],
  name?: string | null,
): PaletteEntry {
  return {
    rgb,
    lab: rgbToLab(rgb[0], rgb[1], rgb[2]),
    locked: false,
    name: name ?? null,
    kind: "solid",
  };
}
