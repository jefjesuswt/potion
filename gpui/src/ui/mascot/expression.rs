//! Facial expressions (eyelids + stroke glyphs) ported from Compose `MascotExpression.kt` (ADR 0022).

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Expression {
    Neutral,
    Happy,
    Laugh,
    Angry,
    Sad,
    Surprised,
    Skeptical,
    Sleepy,
    Focused,
    Wink,
    Dizzy,
    Closed,
    Squeezed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum EyeGlyph {
    Closed,
    Happy,
    Squeezed,
    Cross,
}

impl EyeGlyph {
    pub const ALL: [Self; 4] = [Self::Closed, Self::Happy, Self::Squeezed, Self::Cross];
}

/// Geometry of one eye: upper lid (`lid` 0..1, `tilt` deg toward nose), lower cheek (`bottom` 0..1),
/// size `scale`, and optional stroke `glyph` replacing the oval.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EyeSpec {
    pub lid: f32,
    pub tilt: f32,
    pub bottom: f32,
    pub scale: f32,
    pub glyph: Option<EyeGlyph>,
}

impl EyeSpec {
    pub const OPEN: Self = Self { lid: 0.0, tilt: 0.0, bottom: 0.0, scale: 1.0, glyph: None };
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FaceSpec {
    pub left: EyeSpec,
    pub right: EyeSpec,
    pub dy: f32,
}

pub fn face_of(expr: Expression) -> FaceSpec {
    let same = |e: EyeSpec, dy: f32| FaceSpec { left: e, right: e, dy };
    match expr {
        Expression::Neutral => same(EyeSpec::OPEN, 0.0),
        Expression::Happy => same(EyeSpec { glyph: Some(EyeGlyph::Happy), ..EyeSpec::OPEN }, 0.0),
        Expression::Laugh => same(EyeSpec { glyph: Some(EyeGlyph::Happy), scale: 1.12, ..EyeSpec::OPEN }, -0.6),
        Expression::Angry => same(EyeSpec { lid: 0.44, tilt: 24.0, scale: 0.96, ..EyeSpec::OPEN }, 0.0),
        Expression::Sad => same(EyeSpec { lid: 0.36, tilt: -20.0, bottom: 0.05, ..EyeSpec::OPEN }, 1.2),
        Expression::Surprised => same(EyeSpec { scale: 1.32, ..EyeSpec::OPEN }, -0.8),
        Expression::Skeptical => FaceSpec {
            left: EyeSpec { lid: 0.48, tilt: 4.0, ..EyeSpec::OPEN },
            right: EyeSpec { scale: 1.06, ..EyeSpec::OPEN },
            dy: 0.0,
        },
        Expression::Sleepy => same(EyeSpec { lid: 0.6, ..EyeSpec::OPEN }, 0.8),
        Expression::Focused => same(EyeSpec { lid: 0.26, bottom: 0.12, ..EyeSpec::OPEN }, 0.0),
        Expression::Wink => FaceSpec {
            left: EyeSpec { glyph: Some(EyeGlyph::Happy), ..EyeSpec::OPEN },
            right: EyeSpec { scale: 1.04, ..EyeSpec::OPEN },
            dy: 0.0,
        },
        Expression::Dizzy => same(EyeSpec { glyph: Some(EyeGlyph::Cross), ..EyeSpec::OPEN }, 0.0),
        Expression::Closed => same(EyeSpec { glyph: Some(EyeGlyph::Closed), ..EyeSpec::OPEN }, 0.0),
        Expression::Squeezed => same(EyeSpec { glyph: Some(EyeGlyph::Squeezed), ..EyeSpec::OPEN }, 0.0),
    }
}

pub fn lerp_eye(a: EyeSpec, b: EyeSpec, t: f32) -> EyeSpec {
    let m = |x: f32, y: f32| x + (y - x) * t;
    EyeSpec {
        lid: m(a.lid, b.lid),
        tilt: m(a.tilt, b.tilt),
        bottom: m(a.bottom, b.bottom),
        scale: m(a.scale, b.scale),
        glyph: if t < 0.5 { a.glyph } else { b.glyph },
    }
}

pub fn lerp_face(a: FaceSpec, b: FaceSpec, t: f32) -> FaceSpec {
    FaceSpec {
        left: lerp_eye(a.left, b.left, t),
        right: lerp_eye(a.right, b.right, t),
        dy: a.dy + (b.dy - a.dy) * t,
    }
}
