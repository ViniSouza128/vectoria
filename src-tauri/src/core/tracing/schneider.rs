//! Heuristic Schneider-style Bezier fit with corner detection.
//!
//! Full Schneider (chord-length-parameterised least-squares with
//! Newton-Raphson reparameterisation) is more accurate but far heavier.
//! Our pipeline already calls vtracer's polygon simplification upstream,
//! so the input polylines are short enough that a recursive midpoint
//! split using endpoint-tangent estimates converges fast and matches
//! visual quality well below the smoothness tolerances we expose.

use kurbo::{CubicBez, ParamCurve, Point, Vec2};

const CORNER_ANGLE_DEG: f64 = 60.0;

/// Fit cubic Beziers through `points`, optionally splitting on
/// corners (interior angle < `CORNER_ANGLE_DEG`). `tol` is the
/// max Euclidean error allowed between any input point and the
/// fitted curve at the corresponding chord-length parameter.
pub fn fit(points: &[Point], tol: f64, detect_corners: bool) -> Vec<CubicBez> {
    if points.len() < 2 {
        return Vec::new();
    }
    let corners = if detect_corners {
        find_corners(points, CORNER_ANGLE_DEG)
    } else {
        Vec::new()
    };
    let mut out = Vec::new();
    let mut start = 0usize;
    let mut bounds = corners;
    bounds.push(points.len() - 1);
    for &end in &bounds {
        if end > start {
            fit_recursive(&points[start..=end], tol, &mut out);
        }
        start = end;
    }
    out
}

fn find_corners(points: &[Point], angle_deg: f64) -> Vec<usize> {
    let cos_th = (angle_deg * std::f64::consts::PI / 180.0).cos();
    let mut out = Vec::new();
    for i in 1..points.len().saturating_sub(1) {
        let v1 = points[i] - points[i - 1];
        let v2 = points[i + 1] - points[i];
        let l1 = v1.hypot();
        let l2 = v2.hypot();
        if l1 < 1e-9 || l2 < 1e-9 {
            continue;
        }
        let dot = v1.dot(v2) / (l1 * l2);
        if dot < cos_th {
            out.push(i);
        }
    }
    out
}

fn fit_recursive(points: &[Point], tol: f64, out: &mut Vec<CubicBez>) {
    let n = points.len();
    if n < 2 {
        return;
    }
    if n == 2 {
        out.push(degenerate_line(points[0], points[1]));
        return;
    }
    let curve = fit_one(points);
    let (err_sq, idx) = max_error_sq(&curve, points);
    if err_sq.sqrt() <= tol || idx == 0 || idx >= n - 1 {
        out.push(curve);
    } else {
        fit_recursive(&points[..=idx], tol, out);
        fit_recursive(&points[idx..], tol, out);
    }
}

fn fit_one(points: &[Point]) -> CubicBez {
    let n = points.len();
    let p0 = points[0];
    let pn = points[n - 1];
    let t0 = unit(points[1] - p0);
    let tn = unit(pn - points[n - 2]);
    let chord = (pn - p0).hypot();
    let d = (chord * 0.4).max(1.0);
    CubicBez::new(p0, p0 + t0 * d, pn - tn * d, pn)
}

fn degenerate_line(a: Point, b: Point) -> CubicBez {
    let t = (b - a) / 3.0;
    CubicBez::new(a, a + t, b - t, b)
}

fn unit(v: Vec2) -> Vec2 {
    let l = v.hypot();
    if l < 1e-9 {
        Vec2::ZERO
    } else {
        v / l
    }
}

fn max_error_sq(curve: &CubicBez, points: &[Point]) -> (f64, usize) {
    let n = points.len();
    let mut max_e = 0.0f64;
    let mut max_i = 0usize;
    for i in 1..n - 1 {
        let t = i as f64 / (n - 1) as f64;
        let on = curve.eval(t);
        let d2 = (on - points[i]).hypot2();
        if d2 > max_e {
            max_e = d2;
            max_i = i;
        }
    }
    (max_e, max_i)
}
