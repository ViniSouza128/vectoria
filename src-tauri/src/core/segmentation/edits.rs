//! Pure edit operations on a dense palette-index grid.
//!
//! The frontend mirrors these algorithms in `src/lib/tools/*.ts` for
//! interactive performance (IPC roundtrip per pointermove would blow
//! the 16 ms budget). These functions remain authoritative for batch
//! / CLI / golden-test code paths and for any future server-side
//! validator. See DECISIONS 031.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelChange {
    pub x: u32,
    pub y: u32,
    pub prev: u8,
    pub next: u8,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffOp {
    pub affected_pixels: Vec<PixelChange>,
}

impl DiffOp {
    pub fn invert(&self) -> Self {
        Self {
            affected_pixels: self
                .affected_pixels
                .iter()
                .map(|p| PixelChange {
                    x: p.x,
                    y: p.y,
                    prev: p.next,
                    next: p.prev,
                })
                .collect(),
        }
    }
}

/// Paints a disc of radius `brush_size / 2` (centre included) at
/// `(cx, cy)`. Clipped to the grid; pixels already equal to `color_idx`
/// are skipped so the diff stays tight.
pub fn apply_pencil(
    grid: &mut [u8],
    w: u32,
    h: u32,
    cx: i32,
    cy: i32,
    brush_size: u32,
    color_idx: u8,
) -> DiffOp {
    let r = (brush_size.max(1) as i32) / 2;
    let r_sq = r * r;
    let mut diff: Vec<PixelChange> = Vec::new();
    let w_i = w as i32;
    let h_i = h as i32;
    for dy in -r..=r {
        for dx in -r..=r {
            if dx * dx + dy * dy > r_sq {
                continue;
            }
            let px = cx + dx;
            let py = cy + dy;
            if px < 0 || py < 0 || px >= w_i || py >= h_i {
                continue;
            }
            let i = (py as u32 * w + px as u32) as usize;
            let prev = grid[i];
            if prev != color_idx {
                diff.push(PixelChange {
                    x: px as u32,
                    y: py as u32,
                    prev,
                    next: color_idx,
                });
                grid[i] = color_idx;
            }
        }
    }
    DiffOp { affected_pixels: diff }
}

/// 4-connected flood fill. `palette_lab` lets the tolerance test
/// reach across palette indices whose centroids are within
/// `tolerance` Lab units of the seed pixel's centroid — `tolerance = 0`
/// is the standard exact-match flood.
pub fn apply_fill(
    grid: &mut [u8],
    w: u32,
    h: u32,
    palette_lab: &[[f32; 3]],
    x: u32,
    y: u32,
    color_idx: u8,
    tolerance: u8,
) -> DiffOp {
    if x >= w || y >= h {
        return DiffOp::default();
    }
    let n = grid.len();
    let seed_idx = (y * w + x) as usize;
    let seed = grid[seed_idx];
    if seed == color_idx {
        return DiffOp::default();
    }
    let tol_sq = (tolerance as f32) * (tolerance as f32);
    let seed_lab = palette_lab
        .get(seed as usize)
        .copied()
        .unwrap_or([0.0, 0.0, 0.0]);
    let matches = |c: u8| -> bool {
        if c == seed {
            return true;
        }
        if tolerance == 0 {
            return false;
        }
        let lab = match palette_lab.get(c as usize) {
            Some(v) => *v,
            None => return false,
        };
        let dl = seed_lab[0] - lab[0];
        let da = seed_lab[1] - lab[1];
        let db = seed_lab[2] - lab[2];
        dl * dl + da * da + db * db <= tol_sq
    };

    let mut visited = vec![false; n];
    let mut stack: Vec<(u32, u32)> = Vec::with_capacity(64);
    stack.push((x, y));
    visited[seed_idx] = true;
    let mut diff: Vec<PixelChange> = Vec::new();
    while let Some((cx, cy)) = stack.pop() {
        let ci = (cy * w + cx) as usize;
        let prev = grid[ci];
        if !matches(prev) {
            continue;
        }
        if prev != color_idx {
            diff.push(PixelChange {
                x: cx,
                y: cy,
                prev,
                next: color_idx,
            });
            grid[ci] = color_idx;
        }
        if cx > 0 {
            let ni = ci - 1;
            if !visited[ni] {
                visited[ni] = true;
                stack.push((cx - 1, cy));
            }
        }
        if cx + 1 < w {
            let ni = ci + 1;
            if !visited[ni] {
                visited[ni] = true;
                stack.push((cx + 1, cy));
            }
        }
        if cy > 0 {
            let ni = ci - w as usize;
            if !visited[ni] {
                visited[ni] = true;
                stack.push((cx, cy - 1));
            }
        }
        if cy + 1 < h {
            let ni = ci + w as usize;
            if !visited[ni] {
                visited[ni] = true;
                stack.push((cx, cy + 1));
            }
        }
    }
    DiffOp { affected_pixels: diff }
}

pub fn apply_diff(grid: &mut [u8], w: u32, diff: &DiffOp, forward: bool) {
    for p in &diff.affected_pixels {
        let i = (p.y * w + p.x) as usize;
        if i < grid.len() {
            grid[i] = if forward { p.next } else { p.prev };
        }
    }
}

/// Sample the colour at `(x, y)`. Returns `None` for out-of-bounds.
pub fn sample(grid: &[u8], w: u32, h: u32, x: u32, y: u32) -> Option<u8> {
    if x >= w || y >= h {
        return None;
    }
    grid.get((y * w + x) as usize).copied()
}

#[inline]
fn set_pixel(
    grid: &mut [u8],
    w: u32,
    h: u32,
    x: i32,
    y: i32,
    color: u8,
    diff: &mut Vec<PixelChange>,
) {
    if x < 0 || y < 0 || x as u32 >= w || y as u32 >= h {
        return;
    }
    let i = (y as u32 * w + x as u32) as usize;
    let prev = grid[i];
    if prev != color {
        diff.push(PixelChange {
            x: x as u32,
            y: y as u32,
            prev,
            next: color,
        });
        grid[i] = color;
    }
}

fn stamp_disc(
    grid: &mut [u8],
    w: u32,
    h: u32,
    cx: i32,
    cy: i32,
    r: i32,
    color: u8,
    diff: &mut Vec<PixelChange>,
) {
    if r <= 0 {
        set_pixel(grid, w, h, cx, cy, color, diff);
        return;
    }
    let r_sq = r * r;
    for dy in -r..=r {
        let dy_sq = dy * dy;
        for dx in -r..=r {
            if dx * dx + dy_sq > r_sq {
                continue;
            }
            set_pixel(grid, w, h, cx + dx, cy + dy, color, diff);
        }
    }
}

/// Bresenham line with disc thickness. Mirrors `lib/tools/rasterize.ts::bresenhamLine`.
pub fn apply_line(
    grid: &mut [u8],
    w: u32,
    h: u32,
    x0: i32,
    y0: i32,
    x1: i32,
    y1: i32,
    thickness: u32,
    color: u8,
) -> DiffOp {
    let r = (thickness.max(1) as i32) / 2;
    let mut cx = x0;
    let mut cy = y0;
    let dx = (x1 - x0).abs();
    let sx: i32 = if x0 < x1 { 1 } else { -1 };
    let dy = -(y1 - y0).abs();
    let sy: i32 = if y0 < y1 { 1 } else { -1 };
    let mut err = dx + dy;
    let mut diff: Vec<PixelChange> = Vec::new();
    loop {
        stamp_disc(grid, w, h, cx, cy, r, color, &mut diff);
        if cx == x1 && cy == y1 {
            break;
        }
        let e2 = 2 * err;
        if e2 >= dy {
            err += dy;
            cx += sx;
        }
        if e2 <= dx {
            err += dx;
            cy += sy;
        }
    }
    DiffOp { affected_pixels: diff }
}

pub fn apply_rect(
    grid: &mut [u8],
    w: u32,
    h: u32,
    x0: i32,
    y0: i32,
    x1: i32,
    y1: i32,
    color: u8,
    filled: bool,
) -> DiffOp {
    let x_min = x0.min(x1);
    let x_max = x0.max(x1);
    let y_min = y0.min(y1);
    let y_max = y0.max(y1);
    let mut diff: Vec<PixelChange> = Vec::new();
    if filled {
        for y in y_min..=y_max {
            for x in x_min..=x_max {
                set_pixel(grid, w, h, x, y, color, &mut diff);
            }
        }
    } else {
        for x in x_min..=x_max {
            set_pixel(grid, w, h, x, y_min, color, &mut diff);
            set_pixel(grid, w, h, x, y_max, color, &mut diff);
        }
        for y in (y_min + 1)..y_max {
            set_pixel(grid, w, h, x_min, y, color, &mut diff);
            set_pixel(grid, w, h, x_max, y, color, &mut diff);
        }
    }
    DiffOp { affected_pixels: diff }
}

pub fn apply_ellipse(
    grid: &mut [u8],
    w: u32,
    h: u32,
    cx: i32,
    cy: i32,
    rx: i32,
    ry: i32,
    color: u8,
    filled: bool,
) -> DiffOp {
    if rx <= 0 || ry <= 0 {
        return DiffOp::default();
    }
    let rxf = rx as f32;
    let ryf = ry as f32;
    let mut diff: Vec<PixelChange> = Vec::new();
    if filled {
        for y in -ry..=ry {
            let yy = (y as f32) / ryf;
            let x_span = (rxf * (1.0 - yy * yy).max(0.0).sqrt()).floor() as i32;
            for x in -x_span..=x_span {
                set_pixel(grid, w, h, cx + x, cy + y, color, &mut diff);
            }
        }
    } else {
        let steps = (8 * rx.max(ry)).max(8) as usize;
        for i in 0..steps {
            let t = (i as f32 / steps as f32) * std::f32::consts::TAU;
            let x = (cx as f32 + rxf * t.cos()).round() as i32;
            let y = (cy as f32 + ryf * t.sin()).round() as i32;
            set_pixel(grid, w, h, x, y, color, &mut diff);
        }
    }
    DiffOp { affected_pixels: diff }
}

pub fn apply_ring(
    grid: &mut [u8],
    w: u32,
    h: u32,
    cx: i32,
    cy: i32,
    outer: i32,
    inner: i32,
    color: u8,
) -> DiffOp {
    if outer <= 0 {
        return DiffOp::default();
    }
    let outer_sq = outer * outer;
    let inner_sq = inner.max(0) * inner.max(0);
    let mut diff: Vec<PixelChange> = Vec::new();
    for y in -outer..=outer {
        let yy = y * y;
        for x in -outer..=outer {
            let d = x * x + yy;
            if d <= outer_sq && d >= inner_sq {
                set_pixel(grid, w, h, cx + x, cy + y, color, &mut diff);
            }
        }
    }
    DiffOp { affected_pixels: diff }
}

fn fill_polygon(
    grid: &mut [u8],
    w: u32,
    h: u32,
    verts: &[(f32, f32)],
    color: u8,
    diff: &mut Vec<PixelChange>,
) {
    if verts.len() < 3 {
        return;
    }
    let (mut y_min, mut y_max) = (f32::INFINITY, f32::NEG_INFINITY);
    for &(_, y) in verts {
        if y < y_min {
            y_min = y;
        }
        if y > y_max {
            y_max = y;
        }
    }
    let y0 = (y_min.floor().max(0.0)) as i32;
    let y1 = (y_max.ceil().min((h - 1) as f32)) as i32;
    let mut xs: Vec<f32> = Vec::new();
    for y in y0..=y1 {
        xs.clear();
        for i in 0..verts.len() {
            let (ax, ay) = verts[i];
            let (bx, by) = verts[(i + 1) % verts.len()];
            let fy = y as f32;
            if (ay <= fy && by > fy) || (by <= fy && ay > fy) {
                let t = (fy - ay) / (by - ay);
                xs.push(ax + t * (bx - ax));
            }
        }
        xs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let mut i = 0;
        while i + 1 < xs.len() {
            let xa = xs[i].floor().max(0.0) as i32;
            let xb = xs[i + 1].ceil().min((w - 1) as f32) as i32;
            for x in xa..=xb {
                set_pixel(grid, w, h, x, y, color, diff);
            }
            i += 2;
        }
    }
}

pub fn apply_star(
    grid: &mut [u8],
    w: u32,
    h: u32,
    cx: i32,
    cy: i32,
    outer: i32,
    inner: i32,
    points: u32,
    rotation: f32,
    color: u8,
) -> DiffOp {
    if outer <= 0 || points < 3 {
        return DiffOp::default();
    }
    let n = (points * 2) as usize;
    let step = std::f32::consts::PI / points as f32;
    let start = rotation - std::f32::consts::FRAC_PI_2;
    let mut verts: Vec<(f32, f32)> = Vec::with_capacity(n);
    for i in 0..n {
        let r = if i % 2 == 0 { outer as f32 } else { inner.max(0) as f32 };
        let a = start + (i as f32) * step;
        verts.push((cx as f32 + r * a.cos(), cy as f32 + r * a.sin()));
    }
    let mut diff: Vec<PixelChange> = Vec::new();
    fill_polygon(grid, w, h, &verts, color, &mut diff);
    DiffOp { affected_pixels: diff }
}

pub fn apply_polygon(
    grid: &mut [u8],
    w: u32,
    h: u32,
    cx: i32,
    cy: i32,
    radius: i32,
    sides: u32,
    rotation: f32,
    color: u8,
) -> DiffOp {
    if radius <= 0 || sides < 3 {
        return DiffOp::default();
    }
    let start = rotation - std::f32::consts::FRAC_PI_2;
    let step = std::f32::consts::TAU / sides as f32;
    let mut verts: Vec<(f32, f32)> = Vec::with_capacity(sides as usize);
    for i in 0..sides {
        let a = start + (i as f32) * step;
        verts.push((
            cx as f32 + (radius as f32) * a.cos(),
            cy as f32 + (radius as f32) * a.sin(),
        ));
    }
    let mut diff: Vec<PixelChange> = Vec::new();
    fill_polygon(grid, w, h, &verts, color, &mut diff);
    DiffOp { affected_pixels: diff }
}
