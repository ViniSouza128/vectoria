//! Raster writers (PNG / JPG / TIFF / WEBP) backed by `resvg` for the
//! SVG → pixmap step and the `image` crate for the final encode.
//!
//! PNG already has its own fast path in `commands::vector::export_png`
//! (resvg's built-in pixmap-to-PNG saver). We mirror that for the
//! three other raster formats by routing through the `image` crate,
//! which gives us per-format options (JPEG quality, WebP lossless,
//! TIFF alpha channel).
//!
//! All four formats accept a target `width × height`; `resvg` scales
//! the SVG to fit that pixmap. Aspect lock is the caller's job.

use image::{codecs, ColorType, ImageEncoder};
use resvg::{tiny_skia, usvg};

#[derive(Debug, Clone, Copy)]
pub struct RasterOpts {
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Copy)]
pub struct JpgOpts {
    pub width: u32,
    pub height: u32,
    pub quality: u8, // 1-100
}

#[derive(Debug, Clone, Copy)]
pub struct TiffOpts {
    pub width: u32,
    pub height: u32,
    pub alpha: bool,
}

#[derive(Debug, Clone, Copy)]
pub struct WebpOpts {
    pub width: u32,
    pub height: u32,
    pub quality: u8,
    pub lossless: bool,
}

pub fn rasterise(svg: &str, opts: RasterOpts) -> Result<tiny_skia::Pixmap, String> {
    if opts.width == 0 || opts.height == 0 {
        return Err("zero target size".into());
    }
    let usvg_opt = usvg::Options::default();
    let tree = usvg::Tree::from_str(svg, &usvg_opt).map_err(|e| format!("usvg parse: {e}"))?;
    let mut pixmap = tiny_skia::Pixmap::new(opts.width, opts.height)
        .ok_or_else(|| "pixmap alloc failed".to_string())?;
    let size = tree.size();
    let sx = opts.width as f32 / size.width();
    let sy = opts.height as f32 / size.height();
    resvg::render(
        &tree,
        tiny_skia::Transform::from_scale(sx, sy),
        &mut pixmap.as_mut(),
    );
    Ok(pixmap)
}

pub fn write_jpg(svg: &str, opts: JpgOpts) -> Result<Vec<u8>, String> {
    let pixmap = rasterise(
        svg,
        RasterOpts {
            width: opts.width,
            height: opts.height,
        },
    )?;
    let rgb = rgba_to_rgb(pixmap.data());
    let mut out: Vec<u8> = Vec::with_capacity((opts.width * opts.height * 3) as usize);
    {
        let quality = opts.quality.clamp(1, 100);
        let enc = codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality);
        enc.write_image(&rgb, opts.width, opts.height, ColorType::Rgb8.into())
            .map_err(|e| format!("jpg encode: {e}"))?;
    }
    Ok(out)
}

pub fn write_tiff(svg: &str, opts: TiffOpts) -> Result<Vec<u8>, String> {
    let pixmap = rasterise(
        svg,
        RasterOpts {
            width: opts.width,
            height: opts.height,
        },
    )?;
    let mut out: Vec<u8> = Vec::with_capacity((opts.width * opts.height * 4) as usize);
    {
        // Use a Cursor — the TIFF encoder needs Seek for the IFD it
        // back-patches at the head of the file.
        let mut cursor = std::io::Cursor::new(&mut out);
        let enc = codecs::tiff::TiffEncoder::new(&mut cursor);
        if opts.alpha {
            enc.write_image(pixmap.data(), opts.width, opts.height, ColorType::Rgba8.into())
                .map_err(|e| format!("tiff encode: {e}"))?;
        } else {
            let rgb = rgba_to_rgb(pixmap.data());
            enc.write_image(&rgb, opts.width, opts.height, ColorType::Rgb8.into())
                .map_err(|e| format!("tiff encode: {e}"))?;
        }
    }
    Ok(out)
}

pub fn write_webp(svg: &str, opts: WebpOpts) -> Result<Vec<u8>, String> {
    let pixmap = rasterise(
        svg,
        RasterOpts {
            width: opts.width,
            height: opts.height,
        },
    )?;
    // image 0.25's WebP encoder is lossless only. For quality-based
    // lossy WebP we'd need libwebp; leaving that for E19. The
    // `lossless` + `quality` fields in opts are accepted in the API
    // so callers don't change shape later — only `lossless` actually
    // routes today.
    let _ = (opts.quality, opts.lossless);
    let mut out: Vec<u8> = Vec::new();
    {
        let enc = codecs::webp::WebPEncoder::new_lossless(&mut out);
        enc.write_image(pixmap.data(), opts.width, opts.height, ColorType::Rgba8.into())
            .map_err(|e| format!("webp encode: {e}"))?;
    }
    Ok(out)
}

fn rgba_to_rgb(rgba: &[u8]) -> Vec<u8> {
    let n = rgba.len() / 4;
    let mut out = Vec::with_capacity(n * 3);
    for px in rgba.chunks_exact(4) {
        // tiny_skia stores premultiplied alpha — unpremultiply by
        // alpha when downgrading to opaque RGB so partial-alpha
        // pixels don't render too dark on JPG/TIFF-no-alpha output.
        let a = px[3] as f32;
        if a <= 0.0 {
            out.extend_from_slice(&[255, 255, 255]);
            continue;
        }
        let inv = 255.0 / a;
        out.push((px[0] as f32 * inv).round().clamp(0.0, 255.0) as u8);
        out.push((px[1] as f32 * inv).round().clamp(0.0, 255.0) as u8);
        out.push((px[2] as f32 * inv).round().clamp(0.0, 255.0) as u8);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" width="8" height="8"><rect width="8" height="8" fill="#FF8000"/></svg>"##;

    #[test]
    fn jpg_header_present() {
        let out = write_jpg(SAMPLE, JpgOpts { width: 8, height: 8, quality: 80 }).unwrap();
        assert!(out.starts_with(&[0xFF, 0xD8])); // JPEG SOI
    }

    #[test]
    fn tiff_header_present() {
        let out = write_tiff(SAMPLE, TiffOpts { width: 8, height: 8, alpha: true }).unwrap();
        // TIFF either II*\0 (little-endian) or MM\0*.
        assert!(out.starts_with(b"II*\0") || out.starts_with(b"MM\0*"));
    }

    #[test]
    fn webp_header_present() {
        let out = write_webp(SAMPLE, WebpOpts { width: 8, height: 8, quality: 80, lossless: true }).unwrap();
        // WebP RIFF container: "RIFF" + size + "WEBP".
        assert!(out.starts_with(b"RIFF"));
        assert_eq!(&out[8..12], b"WEBP");
    }
}
