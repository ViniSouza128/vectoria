//! DXF writer for CAD interchange.
//!
//! Strategy: every SVG subpath becomes a single `LwPolyline` entity.
//! Cubic-bezier segments are flattened to N straight segments (`BEZ_SAMPLES`)
//! since LwPolyline only supports straight + arc (`bulge`) edges, and
//! reconstructing arcs from arbitrary cubics is a multi-pass approximation
//! that no DXF consumer would interpret consistently.
//!
//! Colors: assigned via the entity's 24-bit color field (`color_24_bit`,
//! group code 420, R2004+) and an ACI approximation as a fallback so
//! pre-R2004 viewers still pick a sensible match. Layer is "0".
//!
//! Coordinate space: 1 SVG unit → 1 DXF drawing unit, but with the Y
//! axis flipped so that what reads top-down in SVG reads bottom-up in
//! CAD (DXF default is mathematician Y-up). Otherwise importing into
//! AutoCAD / FreeCAD mirrors the artwork vertically.

use super::svgdoc::{PathDef, SvgDoc};
use dxf::entities::{Entity, EntityType, LwPolyline};
use dxf::enums::AcadVersion;
use dxf::{Color, Drawing, LwPolylineVertex};

const BEZ_SAMPLES: usize = 8;

pub fn write(doc: &SvgDoc) -> Result<Vec<u8>, String> {
    let mut drawing = Drawing::new();
    // Default header is R12, which predates both LwPolyline (R14) and
    // 24-bit colour (R2004). Bump to R2004 so both ship.
    drawing.header.version = AcadVersion::R2004;
    let height = doc.height;
    for p in &doc.paths {
        add_path(&mut drawing, p, height);
    }
    let mut buf: Vec<u8> = Vec::with_capacity(8192);
    drawing
        .save(&mut buf)
        .map_err(|e| format!("dxf save: {e}"))?;
    Ok(buf)
}

fn add_path(drawing: &mut Drawing, p: &PathDef, height: f64) {
    for sp in &p.data.subpaths {
        let mut verts: Vec<LwPolylineVertex> = Vec::with_capacity(1 + sp.beziers.len() * BEZ_SAMPLES);
        verts.push(vertex(sp.start.x, height - sp.start.y));
        let mut prev = sp.start;
        for (c1, c2, end) in &sp.beziers {
            for s in 1..=BEZ_SAMPLES {
                let t = s as f64 / BEZ_SAMPLES as f64;
                let pt = cubic_eval(prev, *c1, *c2, *end, t);
                verts.push(vertex(pt.0, height - pt.1));
            }
            prev = *end;
        }
        let flags = if sp.closed { 1 } else { 0 };
        let mut lw = LwPolyline {
            flags,
            vertices: verts,
            ..Default::default()
        };
        // `constant_width = 0.0` is implied by Default; left explicit
        // for the reader's benefit if they grep this file later.
        lw.constant_width = 0.0;
        let mut ent = Entity::new(EntityType::LwPolyline(lw));
        if let Some(rgb) = p.fill {
            ent.common.color_24_bit = encode_true_color(rgb);
            ent.common.color = Color::from_index(aci_of(rgb));
        }
        ent.common.layer = "0".to_string();
        drawing.add_entity(ent);
    }
}

fn vertex(x: f64, y: f64) -> LwPolylineVertex {
    LwPolylineVertex {
        x,
        y,
        ..Default::default()
    }
}

fn cubic_eval(p0: super::svgpath::Pt, c1: super::svgpath::Pt, c2: super::svgpath::Pt, p3: super::svgpath::Pt, t: f64) -> (f64, f64) {
    let u = 1.0 - t;
    let b0 = u * u * u;
    let b1 = 3.0 * u * u * t;
    let b2 = 3.0 * u * t * t;
    let b3 = t * t * t;
    (
        b0 * p0.x + b1 * c1.x + b2 * c2.x + b3 * p3.x,
        b0 * p0.y + b1 * c1.y + b2 * c2.y + b3 * p3.y,
    )
}

fn encode_true_color([r, g, b]: [u8; 3]) -> i32 {
    // AutoCAD 24-bit color: 0x00RRGGBB packed as i32.
    ((r as i32) << 16) | ((g as i32) << 8) | (b as i32)
}

/// Map a 24-bit RGB to the nearest ACI in the standard 9-color tier.
/// We deliberately keep the table small — viewers that honour
/// `color_24_bit` use the true color anyway; the ACI is just a
/// downgrade path for legacy consumers.
fn aci_of(rgb: [u8; 3]) -> u8 {
    const REF: [([u8; 3], u8); 10] = [
        ([0, 0, 0], 7),         // black (ACI 7 = white-on-black / vice versa)
        ([255, 0, 0], 1),       // red
        ([255, 255, 0], 2),     // yellow
        ([0, 255, 0], 3),       // green
        ([0, 255, 255], 4),     // cyan
        ([0, 0, 255], 5),       // blue
        ([255, 0, 255], 6),     // magenta
        ([128, 128, 128], 8),   // dark gray
        ([192, 192, 192], 9),   // light gray
        ([255, 255, 255], 7),   // white
    ];
    let mut best_idx = 7;
    let mut best_d = i32::MAX;
    for (c, aci) in &REF {
        let d = (c[0] as i32 - rgb[0] as i32).pow(2)
            + (c[1] as i32 - rgb[1] as i32).pow(2)
            + (c[2] as i32 - rgb[2] as i32).pow(2);
        if d < best_d {
            best_d = d;
            best_idx = *aci;
        }
    }
    best_idx
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::export::svgdoc;

    #[test]
    fn writes_dxf_with_section_markers() {
        let doc = svgdoc::parse(
            r##"<svg viewBox="0 0 50 50"><path d="M0 0 L25 50 Z" fill="#FF0000"/></svg>"##,
        );
        let bytes = write(&doc).expect("dxf save");
        let txt = String::from_utf8_lossy(&bytes);
        // DXF files are line-pair: code on one line, value on the next.
        // Every valid file ends with EOF.
        assert!(txt.contains("SECTION"));
        assert!(txt.contains("ENTITIES"));
        assert!(txt.contains("LWPOLYLINE"));
        assert!(txt.contains("EOF"));
    }

    #[test]
    fn aci_picks_red_for_pure_red() {
        assert_eq!(aci_of([255, 0, 0]), 1);
        assert_eq!(aci_of([240, 10, 5]), 1);
    }
}
