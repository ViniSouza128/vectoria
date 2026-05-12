//! Ramer-Douglas-Peucker polyline simplification.

use kurbo::Point;

/// Returns the subset of `points` whose perpendicular distance from the
/// chord between their neighbours exceeds `epsilon`. First and last
/// points are always preserved.
pub fn simplify(points: &[Point], epsilon: f64) -> Vec<Point> {
    let n = points.len();
    if n < 3 || epsilon <= 0.0 {
        return points.to_vec();
    }
    let mut keep = vec![false; n];
    keep[0] = true;
    keep[n - 1] = true;
    walk(points, 0, n - 1, epsilon, &mut keep);
    points
        .iter()
        .enumerate()
        .filter_map(|(i, p)| if keep[i] { Some(*p) } else { None })
        .collect()
}

fn walk(points: &[Point], i0: usize, i1: usize, eps: f64, keep: &mut [bool]) {
    if i1 <= i0 + 1 {
        return;
    }
    let p0 = points[i0];
    let p1 = points[i1];
    let mut max_d = 0.0f64;
    let mut max_i = i0;
    for i in (i0 + 1)..i1 {
        let d = perp_distance(points[i], p0, p1);
        if d > max_d {
            max_d = d;
            max_i = i;
        }
    }
    if max_d > eps {
        keep[max_i] = true;
        walk(points, i0, max_i, eps, keep);
        walk(points, max_i, i1, eps, keep);
    }
}

fn perp_distance(p: Point, a: Point, b: Point) -> f64 {
    let ab = b - a;
    let len = ab.hypot();
    if len < 1e-9 {
        return (p - a).hypot();
    }
    let ap = p - a;
    (ap.cross(ab) / len).abs()
}
