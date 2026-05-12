# Algorithms

Detailed pipeline notes. Each section maps to a stage in
`src-tauri/src/core/`.

## 0. Pipeline overview

```
RAW IMAGE
  ↓ image::open + with_guessed_format               (image)
DENOISE
  ↓ median 3×3 + bilateral (edge-preserving)        (imageproc, phase 2-3)
COLOR QUANTIZATION
  ↓ k-means in Lab, locked colors fixed             (palette + linfa, phase 1)
SEGMENTATION
  ↓ region growing + AA rejection                   (custom, phase 1+2)
[ user edits via Edit Segmentation ]                (phase 2)
VECTORIZATION
  ↓ vtracer per color mask + merge                  (vtracer, phase 1)
PATH SMOOTHING
  ↓ Schneider Bezier fit + corner detect + RDP      (kurbo, phase 1+3)
[ user edits via Vector Editor ]                    (phase 4)
EXPORT
  ↓ writers per format                              (custom, phase 1+5)
```

## 1. Color quantization

Lab color space. RGB → Lab via `palette` crate. K-means via
`linfa-clustering`. Locked palette colors become fixed centroids:
the algorithm assigns pixels to nearest centroid (locked or free)
each iteration; only **free** centroids are recomputed.

**Auto-detect optimal count** uses silhouette score: try k = 2..16,
pick the k with the highest mean silhouette. Fast for 2048² because
we down-sample to 64K representative pixels first (stratified random
sampling preserves rare colors).

Performance budget: < 800 ms for 2048² with k = 8.

## 2. Segmentation

Each pixel is assigned to its nearest palette color (closest in Lab).
Then connected-component labeling produces the region map. To reject
anti-aliasing artifacts, regions smaller than `min_pixels` AND lying
entirely on a boundary between two larger regions get re-assigned to
the dominant neighbor.

**RLE encoding** stores the region map as `(label u32, run_length u32)`
pairs. For typical images this is 5-10× smaller than a flat `u32`
buffer. The format is endian-neutral (little-endian on disk).

**Confidence heatmap** records, per pixel, the gap between its winning
distance and the runner-up's distance. Small gap = uncertain. Visualised
as a cool→warm gradient overlay.

## 3. Vectorization

We reuse `vtracer`'s `convert_image_to_svg` per color mask, then merge
the resulting paths into a single SVG with one `<path>` per (color,
connected component). The merge step preserves z-order from the
segmentation labels (lower label = drawn first = behind).

**Per-region smoothness**: vtracer is invoked once with global params,
then the user can override smoothness on a per-region basis from the
Path Smoothing page. The override re-runs vtracer for **just that
region's mask** and patches the SVG.

Performance budget: < 3 s for 2048² with k = 8.

## 4. Path smoothing (Schneider + RDP)

After vtracer, paths can be too detailed (lots of anchors). We apply:

1. **Ramer-Douglas-Peucker (RDP)** to drop near-collinear anchors
   (tolerance scales with `Number of Nodes` slider).
2. **Schneider's algorithm** to refit Bezier curves through the
   remaining anchors with corner detection (sharp corners are
   preserved when `Detect Sharp Corners` is on).
3. Output: cubic Bezier path (matches SVG's `<path d="M ... C ...">`).

Both algorithms are O(n log n) typical, O(n²) worst case. For 5000
anchors per path, the budget is < 100 ms.

## 5. Booleans (Vector Editor, Phase 4)

We piggy-back on `paper.js` for boolean ops in the editor (Unite,
Subtract, Intersect, Exclude, Divide, Trim). Server-side (Rust)
boolean ops are not currently planned; if export-time boolean is
ever needed (e.g. flatten artwork before EPS export), `kurbo` plus
a manual Vatti-style implementation is the path.

## 6. Export writers

| Format | Lib                           | Notes                                |
|--------|-------------------------------|--------------------------------------|
| SVG    | direct write of canonical svg | reference format                     |
| EPS    | hand-rolled writer            | PostScript level 2                   |
| PDF    | `printpdf` or hand-rolled     | TBD Phase 5                          |
| AI     | EPS-with-AI-marker            | matches Adobe's open spec for legacy |
| EMF    | `emf-rs` or hand-rolled       | Win32 metafile                       |
| DXF    | `dxf` crate                   | AutoCAD                              |
| PNG    | `image`                       | bitmap rasterize via resvg           |
| JPG    | `image`                       | quality slider                       |
| TIFF   | `image`                       | with optional alpha                  |
| WEBP   | `image`                       | lossy and lossless                   |
