//! Enhanced Metafile (EMF) writer for Win32 / Office compatibility.
//!
//! Hand-rolled because the only existing Rust EMF emitters either
//! ship with a heavy GDI binding (windows-rs) or only read EMFs. The
//! subset we need is small:
//!   - EMR_HEADER             (file header)
//!   - EMR_CREATEBRUSHINDIRECT + EMR_SELECTOBJECT + EMR_DELETEOBJECT
//!     (set fill color per path)
//!   - EMR_BEGINPATH / EMR_ENDPATH  (path scope)
//!   - EMR_MOVETOEX           (subpath start)
//!   - EMR_POLYBEZIERTO       (cubic bezier sequence, 32-bit coords)
//!   - EMR_CLOSEFIGURE        (`Z` close)
//!   - EMR_FILLPATH           (paint)
//!   - EMR_EOF                (trailer)
//!
//! Coordinate system: EMF is y-down, origin top-left — same as SVG —
//! so we write pixel coords straight through with no flip. Device
//! units = pixels; HIMETRIC frame derives from a fixed 96 DPI
//! conversion (1 px ≈ 0.2646 mm) so 1 unit consistently means 1 px
//! when rendered at 100 %.
//!
//! Format reference: MS-EMF v3 (Microsoft Open Specification).

use super::svgdoc::SvgDoc;

const PX_TO_HIMETRIC: f64 = 25.4 / 96.0 * 100.0; // 0.01 mm units per px ≈ 26.46
const SIGN_EMF: u32 = 0x464D_4520; // "EMF " in 0x00BBGGRR-style LE
const HEADER_VERSION: u32 = 0x0001_0000;

// Record types we emit.
const EMR_HEADER: u32 = 0x0001;
const EMR_EOF: u32 = 0x000E;
const EMR_MOVETOEX: u32 = 0x001B;
const EMR_SELECTOBJECT: u32 = 0x0025;
const EMR_CREATEBRUSHINDIRECT: u32 = 0x0027;
const EMR_DELETEOBJECT: u32 = 0x0028;
const EMR_BEGINPATH: u32 = 0x003B;
const EMR_ENDPATH: u32 = 0x003C;
const EMR_CLOSEFIGURE: u32 = 0x003D;
const EMR_FILLPATH: u32 = 0x003E;
const EMR_POLYBEZIERTO: u32 = 0x005A;

const BS_SOLID: u32 = 0x0000_0000;

pub fn write(doc: &SvgDoc) -> Vec<u8> {
    let (bounds_px, bounds_himetric, dev_px, dev_mm) = compute_bounds(doc);
    let mut body: Vec<u8> = Vec::with_capacity(4096);

    let mut record_count: u32 = 1; // includes the EMR_HEADER
    let mut handle_count: u16 = 1; // index 0 is reserved per MS-EMF

    for p in &doc.paths {
        let Some(rgb) = p.fill else { continue };
        let handle = handle_count as u32;
        handle_count = handle_count.saturating_add(1);

        write_create_brush(&mut body, handle, rgb);
        record_count += 1;
        write_select_object(&mut body, handle);
        record_count += 1;
        write_begin_path(&mut body);
        record_count += 1;
        for sp in &p.data.subpaths {
            write_moveto(&mut body, sp.start.x as i32, sp.start.y as i32);
            record_count += 1;
            // Pack every bezier triple into one POLYBEZIERTO so the
            // record count stays low — viewers tolerate hundreds of
            // beziers in a single record.
            let mut pts: Vec<(i32, i32)> = Vec::with_capacity(sp.beziers.len() * 3);
            for (c1, c2, end) in &sp.beziers {
                pts.push((c1.x as i32, c1.y as i32));
                pts.push((c2.x as i32, c2.y as i32));
                pts.push((end.x as i32, end.y as i32));
            }
            if !pts.is_empty() {
                let path_b = subpath_bounds(sp);
                write_polybezierto(&mut body, path_b, &pts);
                record_count += 1;
            }
            if sp.closed {
                write_simple(&mut body, EMR_CLOSEFIGURE);
                record_count += 1;
            }
        }
        write_simple(&mut body, EMR_ENDPATH);
        record_count += 1;
        write_fill_path(&mut body, bounds_px);
        record_count += 1;
        write_delete_object(&mut body, handle);
        record_count += 1;
    }

    // EOF is the last record; counted in record_count below.
    let mut eof: Vec<u8> = Vec::with_capacity(20);
    push_u32(&mut eof, EMR_EOF);
    push_u32(&mut eof, 20);
    push_u32(&mut eof, 0); // nPalEntries
    push_u32(&mut eof, 0); // offPalEntries
    push_u32(&mut eof, 20); // nSizeLast
    record_count += 1;

    let header = build_header(
        bounds_px,
        bounds_himetric,
        body.len() + eof.len() + 88,
        record_count,
        handle_count,
        dev_px,
        dev_mm,
    );

    let mut out = Vec::with_capacity(header.len() + body.len() + eof.len());
    out.extend_from_slice(&header);
    out.extend_from_slice(&body);
    out.extend_from_slice(&eof);
    out
}

fn compute_bounds(doc: &SvgDoc) -> ((i32, i32, i32, i32), (i32, i32, i32, i32), (u32, u32), (u32, u32)) {
    let w = doc.width.max(1.0);
    let h = doc.height.max(1.0);
    let left = 0_i32;
    let top = 0_i32;
    let right = w.ceil() as i32 - 1;
    let bottom = h.ceil() as i32 - 1;
    let frame_l = (left as f64 * PX_TO_HIMETRIC) as i32;
    let frame_t = (top as f64 * PX_TO_HIMETRIC) as i32;
    let frame_r = (w * PX_TO_HIMETRIC) as i32;
    let frame_b = (h * PX_TO_HIMETRIC) as i32;
    let dev_px = (w.ceil() as u32, h.ceil() as u32);
    let dev_mm = ((w * 25.4 / 96.0) as u32, (h * 25.4 / 96.0) as u32);
    (
        (left, top, right, bottom),
        (frame_l, frame_t, frame_r, frame_b),
        dev_px,
        dev_mm,
    )
}

fn build_header(
    bounds: (i32, i32, i32, i32),
    frame: (i32, i32, i32, i32),
    file_size: usize,
    records: u32,
    handles: u16,
    dev_px: (u32, u32),
    dev_mm: (u32, u32),
) -> Vec<u8> {
    let mut h: Vec<u8> = Vec::with_capacity(88);
    push_u32(&mut h, EMR_HEADER);
    push_u32(&mut h, 88); // size of this record
    push_rect(&mut h, bounds);
    push_rect(&mut h, frame);
    push_u32(&mut h, SIGN_EMF);
    push_u32(&mut h, HEADER_VERSION);
    push_u32(&mut h, file_size as u32);
    push_u32(&mut h, records);
    push_u16(&mut h, handles);
    push_u16(&mut h, 0); // sReserved
    push_u32(&mut h, 0); // nDescription
    push_u32(&mut h, 0); // offDescription
    push_u32(&mut h, 0); // nPalEntries
    push_u32(&mut h, dev_px.0);
    push_u32(&mut h, dev_px.1);
    push_u32(&mut h, dev_mm.0);
    push_u32(&mut h, dev_mm.1);
    debug_assert_eq!(h.len(), 88);
    h
}

fn write_create_brush(out: &mut Vec<u8>, ih: u32, rgb: [u8; 3]) {
    push_u32(out, EMR_CREATEBRUSHINDIRECT);
    push_u32(out, 24);
    push_u32(out, ih);
    // LOGBRUSH32: style + color (0x00BBGGRR) + hatch
    push_u32(out, BS_SOLID);
    push_u32(out, colorref(rgb));
    push_u32(out, 0); // hatch
}

fn write_select_object(out: &mut Vec<u8>, ih: u32) {
    push_u32(out, EMR_SELECTOBJECT);
    push_u32(out, 12);
    push_u32(out, ih);
}

fn write_delete_object(out: &mut Vec<u8>, ih: u32) {
    push_u32(out, EMR_DELETEOBJECT);
    push_u32(out, 12);
    push_u32(out, ih);
}

fn write_begin_path(out: &mut Vec<u8>) {
    write_simple(out, EMR_BEGINPATH);
}

fn write_simple(out: &mut Vec<u8>, kind: u32) {
    push_u32(out, kind);
    push_u32(out, 8);
}

fn write_moveto(out: &mut Vec<u8>, x: i32, y: i32) {
    push_u32(out, EMR_MOVETOEX);
    push_u32(out, 16);
    push_i32(out, x);
    push_i32(out, y);
}

fn write_polybezierto(out: &mut Vec<u8>, bounds: (i32, i32, i32, i32), pts: &[(i32, i32)]) {
    let cnt = pts.len() as u32;
    // size: header 8 + bounds 16 + cnt 4 + pts cnt*8
    let size = 8 + 16 + 4 + cnt * 8;
    push_u32(out, EMR_POLYBEZIERTO);
    push_u32(out, size);
    push_rect(out, bounds);
    push_u32(out, cnt);
    for (x, y) in pts {
        push_i32(out, *x);
        push_i32(out, *y);
    }
}

fn write_fill_path(out: &mut Vec<u8>, bounds: (i32, i32, i32, i32)) {
    push_u32(out, EMR_FILLPATH);
    push_u32(out, 24);
    push_rect(out, bounds);
}

fn subpath_bounds(sp: &super::svgpath::Subpath) -> (i32, i32, i32, i32) {
    let mut lo = (i32::MAX, i32::MAX);
    let mut hi = (i32::MIN, i32::MIN);
    let mut visit = |x: f64, y: f64| {
        let xi = x as i32;
        let yi = y as i32;
        if xi < lo.0 {
            lo.0 = xi;
        }
        if yi < lo.1 {
            lo.1 = yi;
        }
        if xi > hi.0 {
            hi.0 = xi;
        }
        if yi > hi.1 {
            hi.1 = yi;
        }
    };
    visit(sp.start.x, sp.start.y);
    for (a, b, c) in &sp.beziers {
        visit(a.x, a.y);
        visit(b.x, b.y);
        visit(c.x, c.y);
    }
    if lo.0 == i32::MAX {
        return (0, 0, 0, 0);
    }
    (lo.0, lo.1, hi.0, hi.1)
}

fn colorref([r, g, b]: [u8; 3]) -> u32 {
    // 0x00BBGGRR — alpha byte unused on the wire.
    (b as u32) << 16 | (g as u32) << 8 | (r as u32)
}

fn push_u16(out: &mut Vec<u8>, v: u16) {
    out.extend_from_slice(&v.to_le_bytes());
}
fn push_u32(out: &mut Vec<u8>, v: u32) {
    out.extend_from_slice(&v.to_le_bytes());
}
fn push_i32(out: &mut Vec<u8>, v: i32) {
    out.extend_from_slice(&v.to_le_bytes());
}
fn push_rect(out: &mut Vec<u8>, r: (i32, i32, i32, i32)) {
    push_i32(out, r.0);
    push_i32(out, r.1);
    push_i32(out, r.2);
    push_i32(out, r.3);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::export::svgdoc;

    #[test]
    fn header_signature_present() {
        let doc = svgdoc::parse(
            r##"<svg viewBox="0 0 100 80"><path d="M0 0 L100 0 L100 80 Z" fill="#202020"/></svg>"##,
        );
        let emf = write(&doc);
        // EMR_HEADER type at offset 0
        assert_eq!(u32::from_le_bytes(emf[0..4].try_into().unwrap()), EMR_HEADER);
        // Header record size at offset 4
        assert_eq!(u32::from_le_bytes(emf[4..8].try_into().unwrap()), 88);
        // Signature "EMF " at offset 40
        assert_eq!(
            u32::from_le_bytes(emf[40..44].try_into().unwrap()),
            SIGN_EMF
        );
        // File ends with the EOF record (nSizeLast == 20 at last 4 bytes).
        let n = emf.len();
        assert_eq!(u32::from_le_bytes(emf[n - 4..n].try_into().unwrap()), 20);
    }

    #[test]
    fn skips_paths_with_no_fill() {
        let doc = svgdoc::parse(
            r##"<svg viewBox="0 0 10 10"><path d="M0 0 L10 0" fill="none"/></svg>"##,
        );
        let emf = write(&doc);
        // Only the header + EOF should be emitted (88 + 20 bytes).
        assert_eq!(emf.len(), 88 + 20);
    }
}
