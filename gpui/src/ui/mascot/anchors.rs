//! Where a hat and a neck piece sit on each shape, measured from the body's real width row by row
//! (ported from Compose `OutfitAnchors`). Each body is rasterised once with resvg and cached.
use super::outfit::ART_WIDTH;
use super::spec::Shape;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// Accessory centre in viewBox units and the scale applied to its 40-wide art.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Anchor {
    pub x: f32,
    pub y: f32,
    pub scale: f32,
}

const HAT_FIT_WIDTH: f32 = 34.0;
const HAT_SCAN: f32 = 16.0;
const HAT_MIN: f32 = 32.0;
const HAT_MAX: f32 = 56.0;
/// The brim never drops so low that it covers the eyes.
const HAT_EYE_CLEARANCE: f32 = 17.0;
const NECK_BELOW_EYES: f32 = 15.0;
/// Raster pixels per viewBox unit used for measuring.
const RES: f32 = 8.0;

#[derive(Clone, Copy)]
struct Anchors {
    hat: Anchor,
    neck: Anchor,
}

pub fn hat_anchor(shape: &Shape) -> Anchor {
    anchors(shape).hat
}

pub fn neck_anchor(shape: &Shape) -> Anchor {
    anchors(shape).neck
}

fn anchors(shape: &Shape) -> Anchors {
    static CACHE: OnceLock<Mutex<HashMap<&'static str, Anchors>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    if let Some(a) = cache.lock().unwrap().get(shape.id) {
        return *a;
    }
    let a = measure(shape);
    cache.lock().unwrap().insert(shape.id, a);
    a
}

fn measure(shape: &Shape) -> Anchors {
    let mask = BodyMask::render(shape.body);
    let top = mask.top().unwrap_or(0.0);
    let limit = (top + HAT_SCAN).min(shape.eyes.y - HAT_EYE_CLEARANCE);
    let mut best: Option<(f32, (f32, f32))> = None;
    let mut y = top + 0.5;
    while y <= limit {
        if let Some(row) = mask.row(y) {
            if best.is_none_or(|(_, b)| width(row) > width(b)) {
                best = Some((y, row));
            }
            if width(row) >= HAT_FIT_WIDTH {
                break;
            }
        }
        y += 0.5;
    }
    let (by, span) = best.unwrap_or((top, (45.0, 55.0)));
    let w = (width(span) * 1.3).clamp(HAT_MIN, HAT_MAX);
    let hat = Anchor { x: (span.0 + span.1) / 2.0, y: by + 1.0, scale: w / ART_WIDTH };

    let e = &shape.eyes;
    let ny = e.y + NECK_BELOW_EYES * e.scale;
    let nspan = mask.row(ny).unwrap_or((e.x - 20.0, e.x + 20.0));
    let neck = Anchor {
        x: (nspan.0 + nspan.1) / 2.0,
        y: ny,
        scale: (width(nspan) * 0.95 / ART_WIDTH).clamp(0.5, 1.1),
    };
    Anchors { hat, neck }
}

fn width(span: (f32, f32)) -> f32 {
    span.1 - span.0
}

/// Alpha mask of a body path over the 100×100 viewBox.
struct BodyMask {
    side: usize,
    alpha: Vec<u8>,
}

impl BodyMask {
    fn render(d: &str) -> Self {
        let side = (100.0 * RES) as usize;
        let svg = format!(
            r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="{side}" height="{side}"><path d="{d}"/></svg>"#
        );
        let tree = resvg::usvg::Tree::from_str(&svg, &Default::default()).expect("body path parses");
        let mut pixmap = resvg::tiny_skia::Pixmap::new(side as u32, side as u32).expect("pixmap");
        resvg::render(&tree, Default::default(), &mut pixmap.as_mut());
        let alpha = pixmap.pixels().iter().map(|p| p.alpha()).collect();
        Self { side, alpha }
    }

    fn top(&self) -> Option<f32> {
        (0..self.side).find(|&r| self.span_px(r).is_some()).map(|r| r as f32 / RES)
    }

    /// Horizontal extent of the body within the band `y ± 0.25`, or `None` if the body isn't there.
    fn row(&self, y: f32) -> Option<(f32, f32)> {
        let from = ((y - 0.25) * RES).floor().max(0.0) as usize;
        let to = (((y + 0.25) * RES).ceil() as usize).min(self.side);
        (from..to)
            .filter_map(|r| self.span_px(r))
            .reduce(|a, b| (a.0.min(b.0), a.1.max(b.1)))
            .map(|(l, r)| (l as f32 / RES, (r + 1) as f32 / RES))
    }

    fn span_px(&self, row: usize) -> Option<(usize, usize)> {
        let line = &self.alpha[row * self.side..(row + 1) * self.side];
        let left = line.iter().position(|&a| a > 127)?;
        let right = line.iter().rposition(|&a| a > 127)?;
        Some((left, right))
    }
}
