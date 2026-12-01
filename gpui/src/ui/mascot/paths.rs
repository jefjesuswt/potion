//! Cached SVG path parsing, 2D affine transforms (`Mat2D`) and clipped-ellipse math for GPUI vector painting.
use super::expression::EyeSpec;
use super::keyframes::Xf;
use gpui_kit::{
    point, px, FillOptions, FillRule, LineCap, LineJoin, PathBuilder, PathStyle, StrokeOptions,
    Transform,
};
use resvg::tiny_skia::PathSegment;
use std::collections::HashMap;
use std::f32::consts::{PI, TAU};
use std::sync::{Arc, Mutex, OnceLock};

/// Pre-parsed path segment in local viewBox units (parsed once via `usvg`, never re-parsed per frame).
#[derive(Debug, Clone, Copy)]
pub enum PathSeg {
    MoveTo(f32, f32),
    LineTo(f32, f32),
    QuadTo(f32, f32, f32, f32),
    CubicTo(f32, f32, f32, f32, f32, f32),
    Close,
}

/// Parses an SVG `d` string once via `usvg` (resolving arcs, H/V, relative cmds) and caches its segments.
pub fn parse_cached(d: &'static str) -> Arc<[PathSeg]> {
    static CACHE: OnceLock<Mutex<HashMap<&'static str, Arc<[PathSeg]>>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    if let Some(segs) = cache.lock().unwrap().get(d) {
        return Arc::clone(segs);
    }
    let svg = format!(r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="{d}"/></svg>"#);
    let tree = resvg::usvg::Tree::from_str(&svg, &Default::default()).expect("mascot path parses");
    let mut segs = Vec::new();
    for node in tree.root().children() {
        if let resvg::usvg::Node::Path(p) = node {
            for seg in p.data().segments() {
                match seg {
                    PathSegment::MoveTo(pt) => segs.push(PathSeg::MoveTo(pt.x, pt.y)),
                    PathSegment::LineTo(pt) => segs.push(PathSeg::LineTo(pt.x, pt.y)),
                    PathSegment::QuadTo(c, pt) => segs.push(PathSeg::QuadTo(c.x, c.y, pt.x, pt.y)),
                    PathSegment::CubicTo(c1, c2, pt) => {
                        segs.push(PathSeg::CubicTo(c1.x, c1.y, c2.x, c2.y, pt.x, pt.y))
                    }
                    PathSegment::Close => segs.push(PathSeg::Close),
                }
            }
        }
    }
    let arc: Arc<[PathSeg]> = Arc::from(segs);
    cache.lock().unwrap().insert(d, Arc::clone(&arc));
    arc
}

/// 2D affine transform mapping `(x, y)` → `(a*x + c*y + tx, b*x + d*y + ty)`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Mat2D {
    pub a: f32,
    pub b: f32,
    pub c: f32,
    pub d: f32,
    pub tx: f32,
    pub ty: f32,
}

impl Mat2D {
    pub const IDENTITY: Self = Self { a: 1.0, b: 0.0, c: 0.0, d: 1.0, tx: 0.0, ty: 0.0 };

    pub fn translate(tx: f32, ty: f32) -> Self {
        Self { tx, ty, ..Self::IDENTITY }
    }

    pub fn scale(sx: f32, sy: f32) -> Self {
        Self { a: sx, d: sy, ..Self::IDENTITY }
    }

    pub fn rotate_deg(deg: f32) -> Self {
        let rad = deg * (PI / 180.0);
        let (s, c) = rad.sin_cos();
        Self { a: c, b: s, c: -s, d: c, tx: 0.0, ty: 0.0 }
    }

    /// Column-vector composition: applies `inner` first, then `self`.
    pub fn concat(self, inner: Self) -> Self {
        Self {
            a: self.a * inner.a + self.c * inner.b,
            b: self.b * inner.a + self.d * inner.b,
            c: self.a * inner.c + self.c * inner.d,
            d: self.b * inner.c + self.d * inner.d,
            tx: self.a * inner.tx + self.c * inner.ty + self.tx,
            ty: self.b * inner.tx + self.d * inner.ty + self.ty,
        }
    }

    pub fn then_translate(self, tx: f32, ty: f32) -> Self {
        self.concat(Self::translate(tx, ty))
    }

    pub fn then_scale(self, sx: f32, sy: f32) -> Self {
        self.concat(Self::scale(sx, sy))
    }

    pub fn then_scale_about(self, sx: f32, sy: f32, px: f32, py: f32) -> Self {
        self.then_translate(px, py).then_scale(sx, sy).then_translate(-px, -py)
    }

    /// Applies an [`Xf`] (`translate → rotate → scale`) about `(px, py)` (PORTING.md §Layer tree).
    pub fn then_xf(self, xf: Xf, px: f32, py: f32) -> Self {
        if xf.tx == 0.0 && xf.ty == 0.0 && xf.r == 0.0 && xf.sx == 1.0 && xf.sy == 1.0 {
            return self;
        }
        self.then_translate(xf.tx + px, xf.ty + py)
            .concat(Self::rotate_deg(xf.r))
            .then_scale(xf.sx, xf.sy)
            .then_translate(-px, -py)
    }

    #[cfg(test)]
    pub fn apply(self, x: f32, y: f32) -> (f32, f32) {
        (self.a * x + self.c * y + self.tx, self.b * x + self.d * y + self.ty)
    }

    /// Average linear scale factor (used to convert local stroke width to screen pixels).
    pub fn effective_scale(self) -> f32 {
        let sx = self.a.hypot(self.b);
        let sy = self.c.hypot(self.d);
        0.5 * (sx + sy)
    }

    pub fn to_gpui(self) -> Transform {
        Transform::new(self.a, self.b, self.c, self.d, self.tx, self.ty)
    }
}

/// Builds a filled GPUI path from cached segments (`FillRule::NonZero`, matching PORTING.md).
pub fn fill_path(segs: &[PathSeg], mat: Mat2D) -> Option<gpui_kit::Path> {
    let mut b = PathBuilder::fill().with_style(PathStyle::Fill(FillOptions { fill_rule: FillRule::NonZero }));
    emit_segs(&mut b, segs);
    b.transform(mat.to_gpui());
    b.build().ok()
}

/// Builds a round-capped stroked GPUI path from cached segments.
pub fn stroke_path(segs: &[PathSeg], width: f32, mat: Mat2D) -> Option<gpui_kit::Path> {
    let px_w = (width * mat.effective_scale()).max(0.5);
    let mut b = PathBuilder::stroke(px(px_w)).with_style(PathStyle::Stroke(StrokeOptions {
        line_width: px_w,
        line_cap: LineCap::Round,
        line_join: LineJoin::Round,
        miter_limit: 4.0,
    }));
    emit_segs(&mut b, segs);
    b.transform(mat.to_gpui());
    b.build().ok()
}

fn emit_segs(b: &mut PathBuilder, segs: &[PathSeg]) {
    for &seg in segs {
        match seg {
            PathSeg::MoveTo(x, y) => b.move_to(point(px(x), px(y))),
            PathSeg::LineTo(x, y) => b.line_to(point(px(x), px(y))),
            PathSeg::QuadTo(cx, cy, x, y) => b.curve_to(point(px(x), px(y)), point(px(cx), px(cy))),
            PathSeg::CubicTo(c1x, c1y, c2x, c2y, x, y) => {
                b.cubic_bezier_to(point(px(x), px(y)), point(px(c1x), px(c1y)), point(px(c2x), px(c2y)))
            }
            PathSeg::Close => b.close(),
        }
    }
}

/// Builds a filled circle at `(cx, cy)` with radius `r` using a 4-cubic Bezier approximation.
pub fn circle_fill(cx: f32, cy: f32, r: f32, mat: Mat2D) -> Option<gpui_kit::Path> {
    if r <= 0.01 {
        return None;
    }
    let mut b = PathBuilder::fill().with_style(PathStyle::Fill(FillOptions { fill_rule: FillRule::NonZero }));
    emit_ellipse(&mut b, cx, cy, r, r);
    b.transform(mat.to_gpui());
    b.build().ok()
}

/// Builds a stroked circle at `(cx, cy)` with radius `r`.
pub fn circle_stroke(cx: f32, cy: f32, r: f32, width: f32, mat: Mat2D) -> Option<gpui_kit::Path> {
    if r <= 0.01 {
        return None;
    }
    let px_w = (width * mat.effective_scale()).max(0.5);
    let mut b = PathBuilder::stroke(px(px_w)).with_style(PathStyle::Stroke(StrokeOptions {
        line_width: px_w,
        line_cap: LineCap::Round,
        line_join: LineJoin::Round,
        miter_limit: 4.0,
    }));
    emit_ellipse(&mut b, cx, cy, r, r);
    b.transform(mat.to_gpui());
    b.build().ok()
}

fn emit_ellipse(b: &mut PathBuilder, cx: f32, cy: f32, rx: f32, ry: f32) {
    const K: f32 = 0.552_284_8;
    let (kx, ky) = (rx * K, ry * K);
    b.move_to(point(px(cx + rx), px(cy)));
    b.cubic_bezier_to(point(px(cx), px(cy + ry)), point(px(cx + rx), px(cy + ky)), point(px(cx + kx), px(cy + ry)));
    b.cubic_bezier_to(point(px(cx - rx), px(cy)), point(px(cx - kx), px(cy + ry)), point(px(cx - rx), px(cy + ky)));
    b.cubic_bezier_to(point(px(cx), px(cy - ry)), point(px(cx - rx), px(cy - ky)), point(px(cx - kx), px(cy - ry)));
    b.cubic_bezier_to(point(px(cx + rx), px(cy)), point(px(cx + kx), px(cy - ry)), point(px(cx + rx), px(cy - ky)));
    b.close();
}

/// Computes the eye oval polygon clipped by the upper (`lid`, `tilt`) and lower (`bottom`) eyelids
/// (mirrors Compose `EyesPainter.kt::lidClip`).
pub fn clipped_eye_polygon(rx: f32, ry: f32, spec: EyeSpec, inner: f32) -> Vec<(f32, f32)> {
    const N: usize = 24;
    let mut poly: Vec<(f32, f32)> = (0..N)
        .map(|i| {
            let a = (i as f32 / N as f32) * TAU;
            (rx * a.cos(), ry * a.sin())
        })
        .collect();
    let h = ry * 2.0;
    if spec.lid > 0.001 {
        let top = -ry + h * spec.lid;
        let slope = (spec.tilt * PI / 180.0).tan() * inner;
        // Keep points with y >= top + slope * x  →  (y - slope * x - top) >= 0.
        poly = clip_half_plane(&poly, |x, y| y - slope * x - top);
    }
    if spec.bottom > 0.001 {
        let bottom = ry - h * spec.bottom;
        // Keep points with y <= bottom  →  (bottom - y) >= 0.
        poly = clip_half_plane(&poly, |_, y| bottom - y);
    }
    poly
}

/// Builds a filled eye oval, analytically clipped when eyelids are active.
pub fn eye_oval_path(rx: f32, ry: f32, spec: EyeSpec, inner: f32, mat: Mat2D) -> Option<gpui_kit::Path> {
    let mut b = PathBuilder::fill().with_style(PathStyle::Fill(FillOptions { fill_rule: FillRule::NonZero }));
    if spec.lid <= 0.001 && spec.bottom <= 0.001 {
        emit_ellipse(&mut b, 0.0, 0.0, rx, ry);
    } else {
        let poly = clipped_eye_polygon(rx, ry, spec, inner);
        if poly.len() < 3 {
            return None;
        }
        b.move_to(point(px(poly[0].0), px(poly[0].1)));
        for &(x, y) in &poly[1..] {
            b.line_to(point(px(x), px(y)));
        }
        b.close();
    }
    b.transform(mat.to_gpui());
    b.build().ok()
}

fn clip_half_plane(poly: &[(f32, f32)], dist: impl Fn(f32, f32) -> f32) -> Vec<(f32, f32)> {
    if poly.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(poly.len() + 2);
    let mut prev = *poly.last().unwrap();
    let mut prev_d = dist(prev.0, prev.1);
    for &cur in poly {
        let cur_d = dist(cur.0, cur.1);
        let cur_in = cur_d >= 0.0;
        let prev_in = prev_d >= 0.0;
        if cur_in != prev_in {
            let denom = prev_d - cur_d;
            if denom.abs() > 1e-6 {
                let t = (prev_d / denom).clamp(0.0, 1.0);
                out.push((prev.0 + (cur.0 - prev.0) * t, prev.1 + (cur.1 - prev.1) * t));
            }
        }
        if cur_in {
            out.push(cur);
        }
        prev = cur;
        prev_d = cur_d;
    }
    out
}
