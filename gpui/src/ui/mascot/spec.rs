//! Mascot model from `design/mascots/PORTING.md`: shapes, palette, size tiers and per-state looks.
//! Shape and palette rows are generated into `spec_data.rs`; this file holds the types and lookups.
use super::spec_data::{PALETTE, SHAPES};

pub const DEFAULT_SHAPE: &str = "flask";
pub const DEFAULT_COLOR: &str = "ink";

/// Eye pair centre, centre-to-centre gap and scale (before the size tier's eye boost).
pub struct EyePlacement {
    pub x: f32,
    pub y: f32,
    pub gap: f32,
    pub scale: f32,
}

/// Glass highlight, drawn in the eye colour at alpha 0.3.
pub enum Shine {
    Stroke { d: &'static str, width: f32 },
    Fill { d: &'static str },
}

/// One silhouette in the 100×100 viewBox (y grows downward).
pub struct Shape {
    pub id: &'static str,
    pub body: &'static str,
    pub satellite: Option<&'static str>,
    pub origin_y: f32,
    pub eyes: EyePlacement,
    pub shine: Shine,
    pub emit: (f32, f32),
    pub cue: (f32, f32),
    /// Attention ring: centre x, centre y, radius.
    pub halo: (f32, f32, f32),
    pub sweat: (f32, f32),
}

pub struct PaletteColor {
    pub id: &'static str,
    pub fill: u32,
    pub eye: u32,
    pub fill_dark: u32,
    pub eye_dark: u32,
}

impl PaletteColor {
    pub fn fill(&self, dark: bool) -> u32 {
        if dark { self.fill_dark } else { self.fill }
    }
    pub fn eye(&self, dark: bool) -> u32 {
        if dark { self.eye_dark } else { self.eye }
    }
}

pub fn shapes() -> &'static [Shape] {
    SHAPES
}

pub fn palette() -> &'static [PaletteColor] {
    PALETTE
}

/// Unknown ids fall back to the default shape, like the web engine.
pub fn shape(id: &str) -> &'static Shape {
    SHAPES.iter().find(|s| s.id == id).unwrap_or_else(|| shape(DEFAULT_SHAPE))
}

/// Accepts palette ids and the legacy colour names persona.yaml still uses (`purple`, `red`…).
pub fn color(id: &str) -> &'static PaletteColor {
    let id = legacy_color(id).unwrap_or(id);
    PALETTE.iter().find(|c| c.id == id).unwrap_or_else(|| color(DEFAULT_COLOR))
}

pub fn legacy_color(name: &str) -> Option<&'static str> {
    Some(match name {
        "purple" => "violet",
        "red" => "berry",
        "amber" | "yellow" => "honey",
        "blue" => "azure",
        "pink" => "orchid",
        "green" => "moss",
        "orange" => "ember",
        "gray" | "grey" => "slate",
        "black" => "ink",
        _ => return None,
    })
}

/// SPEC.ui colours shared by every mascot.
pub mod ui {
    pub const ALERT: u32 = 0xFFC21A;
    pub const ALERT_INK: u32 = 0x2B1D00;
    pub const STAR: u32 = 0xFFC21A;
    pub fn badge(dark: bool) -> u32 {
        if dark { 0xECEBE7 } else { 0x1C1D1F }
    }
    pub fn stop_gray(dark: bool) -> u32 {
        if dark { 0x5F646C } else { 0xA4A8AF }
    }
    pub fn ring(dark: bool) -> u32 {
        if dark { 0x1A1B1E } else { 0xFFFFFF }
    }
}

/// Size → legibility tier (SPEC.sizes). Motion amplitudes are left out: this port is static.
pub struct SizeTier {
    pub eye_boost: f32,
    pub stroke_boost: f32,
    pub cue_scale: f32,
    pub badge_scale: f32,
    pub shine: bool,
    pub small: bool,
}

pub fn tier(size_px: f32) -> SizeTier {
    if size_px <= 28.0 {
        SizeTier { eye_boost: 1.18, stroke_boost: 1.2, cue_scale: 1.4, badge_scale: 1.25, shine: false, small: true }
    } else if size_px <= 56.0 {
        SizeTier { eye_boost: 1.0, stroke_boost: 1.0, cue_scale: 1.15, badge_scale: 1.1, shine: true, small: false }
    } else {
        SizeTier { eye_boost: 1.0, stroke_boost: 1.0, cue_scale: 1.0, badge_scale: 1.0, shine: true, small: false }
    }
}

/// What a mascot expresses (PORTING.md §States; `queued` is an alias of `starting`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum MascotState {
    Idle,
    Starting,
    Running,
    WaitingPermission,
    Error,
    Stopped,
    Done,
}

impl MascotState {
    pub const ALL: [MascotState; 7] = [
        Self::Idle,
        Self::Starting,
        Self::Running,
        Self::WaitingPermission,
        Self::Error,
        Self::Stopped,
        Self::Done,
    ];
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EyeVariant {
    Open,
    Closed,
    Happy,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Overlay {
    Bubbles,
    Dots,
    Alert,
    Halo,
    Sweat,
    Sparkles,
}

/// Eye-pair pose: `ty` in eye units, scale about the eye-pair centre.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EyePose {
    pub ty: f32,
    pub sx: f32,
    pub sy: f32,
}

/// The still frame of a state: its eyes, pose, overlays and how much the body colour drains.
pub struct StateLook {
    pub eyes: EyeVariant,
    pub pose: EyePose,
    pub overlays: &'static [Overlay],
    pub desaturate: f32,
}

pub fn state_look(state: MascotState) -> StateLook {
    use Overlay::*;
    let neutral = EyePose { ty: 0.0, sx: 1.0, sy: 1.0 };
    let look = |eyes, pose, overlays| StateLook { eyes, pose, overlays, desaturate: 0.0 };
    match state {
        MascotState::Idle => look(EyeVariant::Open, neutral, &[]),
        MascotState::Starting => look(EyeVariant::Open, EyePose { ty: 1.8, sx: 1.0, sy: 0.42 }, &[Dots]),
        MascotState::Running => look(EyeVariant::Open, EyePose { ty: 3.4, sx: 1.0, sy: 0.86 }, &[Bubbles]),
        MascotState::WaitingPermission => {
            look(EyeVariant::Open, EyePose { ty: -0.5, sx: 1.16, sy: 1.16 }, &[Halo, Alert])
        }
        MascotState::Error => look(EyeVariant::Error, neutral, &[Sweat]),
        MascotState::Stopped => StateLook { desaturate: 0.8, ..look(EyeVariant::Closed, neutral, &[]) },
        MascotState::Done => look(EyeVariant::Happy, neutral, &[Sparkles]),
    }
}
