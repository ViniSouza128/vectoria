//! SVG path-data parser used by every vector export (EPS / AI / PDF /
//! EMF / DXF). Lowers the `d="..."` mini-language to a uniform stream
//! of cubic-bezier subpaths.
//!
//! Scope: M/m · L/l · H/h · V/v · C/c · Q/q · S/s · Z/z. Arcs (`A/a`)
//! are not produced by our vtracer pipeline nor by paper.js's SVG
//! exporter for our path types, so we log + drop them rather than
//! pull in a full arc-to-bezier subdivision. Quadratics promote
//! losslessly to cubics so downstream emitters only deal with one
//! curve form.
//!
//! Returns an opaque `Path` consisting of subpaths, each a starting
//! anchor + a list of cubic-bezier segments. Closed subpaths re-add a
//! final segment back to the starting anchor when needed so EMF/DXF
//! emitters don't have to special-case the close.
//!
//! See DECISIONS 062 for the "C-only intermediate" decision.

use std::str::Chars;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pt {
    pub x: f64,
    pub y: f64,
}

impl Pt {
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
    pub fn add(self, o: Pt) -> Pt {
        Pt::new(self.x + o.x, self.y + o.y)
    }
}

/// One subpath = start anchor + a sequence of cubic beziers (control1,
/// control2, end). A closed subpath has `closed = true` and an
/// implicit / explicit edge back to `start`.
#[derive(Debug, Clone)]
pub struct Subpath {
    pub start: Pt,
    pub beziers: Vec<(Pt, Pt, Pt)>,
    pub closed: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Path {
    pub subpaths: Vec<Subpath>,
}

impl Path {
    pub fn bbox(&self) -> Option<(Pt, Pt)> {
        let mut min = Pt::new(f64::INFINITY, f64::INFINITY);
        let mut max = Pt::new(f64::NEG_INFINITY, f64::NEG_INFINITY);
        let mut had = false;
        for sp in &self.subpaths {
            had = true;
            update(&mut min, &mut max, sp.start);
            for (a, b, c) in &sp.beziers {
                update(&mut min, &mut max, *a);
                update(&mut min, &mut max, *b);
                update(&mut min, &mut max, *c);
            }
        }
        if !had {
            return None;
        }
        Some((min, max))
    }
}

fn update(min: &mut Pt, max: &mut Pt, p: Pt) {
    min.x = min.x.min(p.x);
    min.y = min.y.min(p.y);
    max.x = max.x.max(p.x);
    max.y = max.y.max(p.y);
}

pub fn parse(d: &str) -> Path {
    let mut p = Parser::new(d);
    let mut out = Path::default();
    // Current pen position + the most recently-set subpath-start.
    let mut cur = Pt::new(0.0, 0.0);
    let mut start = Pt::new(0.0, 0.0);
    let mut current: Option<Subpath> = None;
    // Last cubic control point — used by S/s to mirror.
    let mut last_c2: Option<Pt> = None;
    // Last quadratic control point — used by T/t to mirror (unused
    // today since we don't emit T, but cheap to track).
    let mut last_q1: Option<Pt> = None;

    while let Some(cmd) = p.skip_ws_then_cmd() {
        let relative = cmd.is_ascii_lowercase();
        let kind = cmd.to_ascii_uppercase();
        match kind {
            'M' => {
                // First M starts a new subpath; subsequent coords in
                // the same M act as implicit L (per SVG spec).
                let mut first = true;
                while let Some((x, y)) = p.next_pair() {
                    let to = abs(relative, cur, Pt::new(x, y));
                    if first {
                        finish_subpath(&mut current, &mut out, /*close=*/ false);
                        current = Some(Subpath {
                            start: to,
                            beziers: Vec::new(),
                            closed: false,
                        });
                        cur = to;
                        start = to;
                        first = false;
                    } else if let Some(sp) = current.as_mut() {
                        sp.beziers.push(line_to_bezier(cur, to));
                        cur = to;
                    }
                    last_c2 = None;
                    last_q1 = None;
                }
            }
            'L' => {
                while let Some((x, y)) = p.next_pair() {
                    let to = abs(relative, cur, Pt::new(x, y));
                    if let Some(sp) = current.as_mut() {
                        sp.beziers.push(line_to_bezier(cur, to));
                    }
                    cur = to;
                    last_c2 = None;
                    last_q1 = None;
                }
            }
            'H' => {
                while let Some(x) = p.next_num() {
                    let nx = if relative { cur.x + x } else { x };
                    let to = Pt::new(nx, cur.y);
                    if let Some(sp) = current.as_mut() {
                        sp.beziers.push(line_to_bezier(cur, to));
                    }
                    cur = to;
                    last_c2 = None;
                    last_q1 = None;
                }
            }
            'V' => {
                while let Some(y) = p.next_num() {
                    let ny = if relative { cur.y + y } else { y };
                    let to = Pt::new(cur.x, ny);
                    if let Some(sp) = current.as_mut() {
                        sp.beziers.push(line_to_bezier(cur, to));
                    }
                    cur = to;
                    last_c2 = None;
                    last_q1 = None;
                }
            }
            'C' => loop {
                let Some((x1, y1)) = p.next_pair() else { break };
                let Some((x2, y2)) = p.next_pair() else { break };
                let Some((x3, y3)) = p.next_pair() else { break };
                let c1 = abs(relative, cur, Pt::new(x1, y1));
                let c2 = abs(relative, cur, Pt::new(x2, y2));
                let end = abs(relative, cur, Pt::new(x3, y3));
                if let Some(sp) = current.as_mut() {
                    sp.beziers.push((c1, c2, end));
                }
                cur = end;
                last_c2 = Some(c2);
                last_q1 = None;
            },
            'S' => loop {
                // First control reflects the previous cubic's c2; if
                // the prior command wasn't C/S, reflect about cur (i.e.
                // c1 = cur), per SVG spec.
                let Some((x2, y2)) = p.next_pair() else { break };
                let Some((x3, y3)) = p.next_pair() else { break };
                let c1 = match last_c2 {
                    Some(c) => Pt::new(2.0 * cur.x - c.x, 2.0 * cur.y - c.y),
                    None => cur,
                };
                let c2 = abs(relative, cur, Pt::new(x2, y2));
                let end = abs(relative, cur, Pt::new(x3, y3));
                if let Some(sp) = current.as_mut() {
                    sp.beziers.push((c1, c2, end));
                }
                cur = end;
                last_c2 = Some(c2);
                last_q1 = None;
            },
            'Q' => loop {
                let Some((x1, y1)) = p.next_pair() else { break };
                let Some((x2, y2)) = p.next_pair() else { break };
                let q1 = abs(relative, cur, Pt::new(x1, y1));
                let end = abs(relative, cur, Pt::new(x2, y2));
                let (c1, c2) = quad_to_cubic(cur, q1, end);
                if let Some(sp) = current.as_mut() {
                    sp.beziers.push((c1, c2, end));
                }
                cur = end;
                last_q1 = Some(q1);
                last_c2 = None;
            },
            'T' => loop {
                let Some((x2, y2)) = p.next_pair() else { break };
                let q1 = match last_q1 {
                    Some(c) => Pt::new(2.0 * cur.x - c.x, 2.0 * cur.y - c.y),
                    None => cur,
                };
                let end = abs(relative, cur, Pt::new(x2, y2));
                let (c1, c2) = quad_to_cubic(cur, q1, end);
                if let Some(sp) = current.as_mut() {
                    sp.beziers.push((c1, c2, end));
                }
                cur = end;
                last_q1 = Some(q1);
                last_c2 = None;
            },
            'A' => {
                // Drop the 7-argument arc (`rx ry x-rot large-arc sweep x y`)
                // with a straight-line approximation. None of our
                // generators emit arcs, so this is defensive only.
                while p.peek_num() {
                    let _ = p.next_num();
                    let _ = p.next_num();
                    let _ = p.next_num();
                    // large-arc + sweep flags are 0/1 with no separator
                    // mandate — parse as numbers regardless.
                    let _ = p.next_num();
                    let _ = p.next_num();
                    let Some((x, y)) = p.next_pair() else { break };
                    let to = abs(relative, cur, Pt::new(x, y));
                    if let Some(sp) = current.as_mut() {
                        sp.beziers.push(line_to_bezier(cur, to));
                    }
                    cur = to;
                }
                last_c2 = None;
                last_q1 = None;
            }
            'Z' => {
                if let Some(sp) = current.as_mut() {
                    // Make the close explicit so EMF/DXF emitters can
                    // walk a uniform list without re-deriving the seam.
                    if sp.start != cur {
                        sp.beziers.push(line_to_bezier(cur, sp.start));
                    }
                    sp.closed = true;
                }
                cur = start;
                finish_subpath(&mut current, &mut out, /*close=*/ true);
                last_c2 = None;
                last_q1 = None;
            }
            _ => {
                // Unknown command — bail to avoid an infinite loop on
                // malformed input. Drop the rest silently; the caller
                // gets whatever was parseable so far.
                break;
            }
        }
    }
    finish_subpath(&mut current, &mut out, false);
    out
}

fn finish_subpath(cur: &mut Option<Subpath>, out: &mut Path, _close: bool) {
    if let Some(sp) = cur.take() {
        if !sp.beziers.is_empty() {
            out.subpaths.push(sp);
        }
    }
}

fn abs(relative: bool, cur: Pt, p: Pt) -> Pt {
    if relative {
        cur.add(p)
    } else {
        p
    }
}

fn line_to_bezier(a: Pt, b: Pt) -> (Pt, Pt, Pt) {
    // Degenerate cubic: control points sit on the line so the curve
    // collapses to the segment a→b. Lets every downstream emitter
    // treat lines and curves uniformly.
    let c1 = Pt::new(a.x + (b.x - a.x) / 3.0, a.y + (b.y - a.y) / 3.0);
    let c2 = Pt::new(a.x + 2.0 * (b.x - a.x) / 3.0, a.y + 2.0 * (b.y - a.y) / 3.0);
    (c1, c2, b)
}

fn quad_to_cubic(p0: Pt, q1: Pt, p2: Pt) -> (Pt, Pt) {
    // Standard degree-elevation: cubic controls sit ⅔ of the way from
    // each endpoint toward the quadratic control point.
    let c1 = Pt::new(p0.x + 2.0 / 3.0 * (q1.x - p0.x), p0.y + 2.0 / 3.0 * (q1.y - p0.y));
    let c2 = Pt::new(p2.x + 2.0 / 3.0 * (q1.x - p2.x), p2.y + 2.0 / 3.0 * (q1.y - p2.y));
    (c1, c2)
}

struct Parser<'a> {
    chars: std::iter::Peekable<Chars<'a>>,
}

impl<'a> Parser<'a> {
    fn new(s: &'a str) -> Self {
        Self { chars: s.chars().peekable() }
    }

    fn skip_ws_then_cmd(&mut self) -> Option<char> {
        loop {
            match self.chars.peek() {
                Some(c) if c.is_whitespace() || *c == ',' => {
                    self.chars.next();
                }
                Some(c) if c.is_ascii_alphabetic() => {
                    return self.chars.next();
                }
                _ => return None,
            }
        }
    }

    fn skip_sep(&mut self) {
        while let Some(c) = self.chars.peek() {
            if c.is_whitespace() || *c == ',' {
                self.chars.next();
            } else {
                break;
            }
        }
    }

    fn peek_num(&mut self) -> bool {
        self.skip_sep();
        matches!(
            self.chars.peek(),
            Some(c) if c.is_ascii_digit() || *c == '-' || *c == '+' || *c == '.'
        )
    }

    fn next_num(&mut self) -> Option<f64> {
        self.skip_sep();
        let mut buf = String::new();
        let mut seen_dot = false;
        let mut seen_e = false;
        let mut started = false;
        while let Some(&c) = self.chars.peek() {
            match c {
                '+' | '-' => {
                    if !started || (seen_e && matches!(buf.chars().last(), Some('e' | 'E'))) {
                        buf.push(c);
                        self.chars.next();
                        started = true;
                    } else {
                        break;
                    }
                }
                '0'..='9' => {
                    buf.push(c);
                    self.chars.next();
                    started = true;
                }
                '.' => {
                    if seen_dot || seen_e {
                        break;
                    }
                    seen_dot = true;
                    buf.push(c);
                    self.chars.next();
                    started = true;
                }
                'e' | 'E' => {
                    if seen_e || !started {
                        break;
                    }
                    seen_e = true;
                    buf.push(c);
                    self.chars.next();
                }
                _ => break,
            }
        }
        if buf.is_empty() || buf == "-" || buf == "+" || buf == "." {
            return None;
        }
        buf.parse::<f64>().ok()
    }

    fn next_pair(&mut self) -> Option<(f64, f64)> {
        let x = self.next_num()?;
        let y = self.next_num()?;
        Some((x, y))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn m_l_z_round_trip() {
        let p = parse("M10 10 L20 30 L40 30 Z");
        assert_eq!(p.subpaths.len(), 1);
        let sp = &p.subpaths[0];
        assert!(sp.closed);
        assert_eq!(sp.start, Pt::new(10.0, 10.0));
        // 3 lines lowered to 3 cubic-bezier-as-line segments (incl
        // the implicit close back to start).
        assert_eq!(sp.beziers.len(), 3);
    }

    #[test]
    fn cubic_passthrough() {
        let p = parse("M0 0 C10 0 20 10 30 10 Z");
        assert_eq!(p.subpaths.len(), 1);
        let sp = &p.subpaths[0];
        assert_eq!(sp.beziers.len(), 2); // 1 cubic + 1 close-line
        let (c1, c2, e) = sp.beziers[0];
        assert_eq!(c1, Pt::new(10.0, 0.0));
        assert_eq!(c2, Pt::new(20.0, 10.0));
        assert_eq!(e, Pt::new(30.0, 10.0));
    }

    #[test]
    fn quad_promotes_to_cubic() {
        let p = parse("M0 0 Q10 10 20 0 Z");
        let sp = &p.subpaths[0];
        let (c1, c2, e) = sp.beziers[0];
        // ⅔-elevation: c1 = p0 + ⅔(q1-p0), c2 = p2 + ⅔(q1-p2)
        assert!((c1.x - 6.666_666).abs() < 1e-3);
        assert!((c2.x - 13.333_333).abs() < 1e-3);
        assert_eq!(e, Pt::new(20.0, 0.0));
    }

    #[test]
    fn relative_moveto_offsets() {
        let p = parse("M10 10 l 5 5 z");
        let sp = &p.subpaths[0];
        assert_eq!(sp.start, Pt::new(10.0, 10.0));
        let last = sp.beziers.last().unwrap().2;
        assert_eq!(last, Pt::new(10.0, 10.0)); // closed back to start
    }
}
