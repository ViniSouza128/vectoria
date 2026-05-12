# Keyboard shortcuts

Authoritative registry. Every binding lives in
`src/lib/shortcuts.ts` — this doc mirrors that file by hand. When you
add or change a binding, edit both.

Conventions:
- **Edit Segmentation** uses single-letter tool shortcuts (preserved
  from the original Vector Magic UX).
- **Vector Editor** uses Adobe Illustrator-style shortcuts (so users
  coming from Illustrator have zero learning curve).
- All bindings are user-rebindable in Settings (Phase 5).

## Global

| Shortcut       | Action                              |
|----------------|-------------------------------------|
| `Ctrl+O`       | Open file (Load Image page)         |
| `Ctrl+S`       | Save project / Save As              |
| `Ctrl+Shift+S` | Save As (always)                    |
| `Ctrl+Z`       | Undo                                |
| `Ctrl+Y`       | Redo                                |
| `Ctrl+Shift+Z` | Redo (alternate)                    |
| `Mouse wheel`  | Zoom in/out the active canvas       |
| `Ctrl+wheel`   | Fine zoom                           |
| `Shift+wheel`  | Pan horizontal                      |
| `Space (hold)` | Temporary pan                       |
| `B`            | Toggle Bitmap layer                 |
| `V`            | Toggle Vector layer (global view)   |
| `S`            | Toggle Segments layer               |
| `P`            | Toggle Paths overlay                |
| `F1`           | Help / contextual help              |

## Edit Segmentation (Page §4.5)

| Shortcut       | Tool                                |
|----------------|-------------------------------------|
| `Z` / `Y` / `T`| Undo / Redo / Revert                |
| `A`            | Pan                                 |
| `D`            | Zap (split + merge)                 |
| `F`            | Fill (flood)                        |
| `X`            | Pencil (`[`/`]` for size)           |
| `C`            | Color eyedropper                    |
| `L`            | Line                                |
| `R`            | Rectangle                           |
| `E`            | Ellipse                             |
| `O`            | Ring/Donut                          |
| `T`            | Star                                |
| `Y`            | Polygon                             |
| `W`            | Magic Wand                          |
| `Tab`          | Toggle Layers panel                 |
| `Ctrl+J`       | Duplicate layer                     |
| `Ctrl+E`       | Merge with layer below              |
| `Ctrl+Shift+↑/↓`| Move selection between layers      |

## Vector Editor (Page §4.9, Illustrator-style)

| Shortcut       | Tool                                |
|----------------|-------------------------------------|
| `V`            | Selection                           |
| `A`            | Direct Selection (anchors)          |
| `P`            | Pen                                 |
| `+`            | Add Anchor                          |
| `-`            | Delete Anchor                       |
| `Shift+C`      | Convert anchor (smooth ↔ corner)   |
| `\`            | Line                                |
| `M`            | Rectangle                           |
| `L`            | Ellipse                             |
| `Shift+S`      | Star                                |
| `Shift+P`      | Polygon                             |
| `Shift+W`      | Width tool                          |
| `I`            | Eyedropper (style picker)           |
| `H`            | Pan tool (or hold Space)            |
| `Z`            | Zoom in (Alt+Z out)                 |
| `Ctrl+R`       | Toggle rulers                       |
| `Ctrl+;`       | Toggle guides                       |
| `Ctrl+Alt+;`   | Lock guides                         |
| `Ctrl+Alt+G`   | Clear all guides                    |
| `Ctrl+'`       | Toggle grid                         |
| `Ctrl+Shift+'` | Toggle snap-to-grid                 |
| `Ctrl+G`       | Group                               |
| `Ctrl+Shift+G` | Ungroup                             |
| `Ctrl+2`       | Lock                                |
| `Ctrl+Alt+2`   | Unlock all                          |
| `Ctrl+3`       | Hide                                |
| `Ctrl+Alt+3`   | Show all                            |
| `Ctrl+]`       | Bring forward                       |
| `Ctrl+[`       | Send backward                       |
| `Ctrl+Shift+]` | Bring to front                      |
| `Ctrl+Shift+[` | Send to back                        |
| `Ctrl+Y`       | Outline mode                        |
| `Ctrl+C`       | Copy                                |
| `Ctrl+V`       | Paste                               |
| `Ctrl+Shift+V` | Paste in place                      |
| `Ctrl+D`       | Duplicate / repeat last transform   |
| `Ctrl+0`       | Fit to view                         |

## Convention notes

- **Y in Edit Segmentation = Polygon**, but **Y in Vector Editor = Redo**.
  The two pages live in different routing trees so the bindings cannot
  collide; the registry scopes shortcuts by page.
- Ctrl is normalized to Cmd on macOS *if* we ever ship there. Win-only
  for v1.0.
