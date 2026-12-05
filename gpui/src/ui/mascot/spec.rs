//! Mascot model from `design/mascots/PORTING.md`: shapes, palette, size tiers and per-state looks.
//! Shape and palette rows are generated into `spec_data.rs`; this file holds the types and lookups.
use super::spec_data::{PALETTE, SHAPES};
use crate::state::session_activity::{SessionActivity, WorkKind};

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

#[derive(Debug, PartialEq, Eq)]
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

/// Size → legibility and motion amplitude tier (PORTING.md §Sizes).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SizeTier {
    pub amp: f32,
    pub amp_a: f32,
    pub eye_boost: f32,
    pub stroke_boost: f32,
    pub cue_scale: f32,
    pub badge_scale: f32,
    pub shine: bool,
    pub small: bool,
}

pub fn tier(size_px: f32) -> SizeTier {
    if size_px <= 28.0 {
        SizeTier {
            amp: 0.4,
            amp_a: 0.85,
            eye_boost: 1.18,
            stroke_boost: 1.2,
            cue_scale: 1.4,
            badge_scale: 1.25,
            shine: false,
            small: true,
        }
    } else if size_px <= 56.0 {
        SizeTier {
            amp: 0.65,
            amp_a: 1.0,
            eye_boost: 1.0,
            stroke_boost: 1.0,
            cue_scale: 1.15,
            badge_scale: 1.1,
            shine: true,
            small: false,
        }
    } else {
        SizeTier {
            amp: 1.0,
            amp_a: 1.0,
            eye_boost: 1.0,
            stroke_boost: 1.0,
            cue_scale: 1.0,
            badge_scale: 1.0,
            shine: true,
            small: false,
        }
    }
}

/// What a mascot expresses: the 9 Compose states plus the 3 live session activities
/// (`docs/features/mascotas-animadas.md`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum MascotState {
    Idle,
    Starting,
    Running,
    WaitingPermission,
    Error,
    Stopped,
    Done,
    Sleeping,
    Reading,
    Thinking,
    Writing,
    Working(WorkKind),
    /// A one-off reaction of the playful mode (not in `ALL`: it isn't a lasting state).
    Reacting(super::reactions::MascotReaction),
}

impl MascotState {
    pub const ALL: [MascotState; 14] = [
        Self::Idle,
        Self::Starting,
        Self::Running,
        Self::WaitingPermission,
        Self::Error,
        Self::Stopped,
        Self::Done,
        Self::Sleeping,
        Self::Reading,
        Self::Thinking,
        Self::Writing,
        Self::Working(WorkKind::Reading),
        Self::Working(WorkKind::Editing),
        Self::Working(WorkKind::Running),
    ];

    /// Test-tag value exposed on `mascot_activity`.
    pub fn activity_tag(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Starting => "starting",
            Self::Running => "running",
            Self::WaitingPermission => "waiting_permission",
            Self::Error => "error",
            Self::Stopped => "stopped",
            Self::Done => "done",
            Self::Sleeping => "sleeping",
            Self::Reading => "reading",
            Self::Thinking => "thinking",
            Self::Writing => "writing",
            Self::Working(WorkKind::Reading) => "working:reading",
            Self::Working(WorkKind::Editing) => "working:editing",
            Self::Working(WorkKind::Running) => "working:running",
            Self::Reacting(r) => r.tag(),
        }
    }

    pub fn from_activity(activity: SessionActivity) -> Self {
        match activity {
            SessionActivity::Idle => Self::Idle,
            SessionActivity::Starting => Self::Starting,
            SessionActivity::Thinking => Self::Thinking,
            SessionActivity::Writing => Self::Writing,
            SessionActivity::Working(k) => Self::Working(k),
            SessionActivity::WaitingPermission => Self::WaitingPermission,
            SessionActivity::Done => Self::Done,
            SessionActivity::Error => Self::Error,
            SessionActivity::Stopped => Self::Stopped,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EyeVariant {
    Open,
    Closed,
    Happy,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Overlay {
    Bubbles,
    Dots,
    Alert,
    Halo,
    Sweat,
    Sparkles,
}

/// Eye-pair pose: `tx`/`ty` in eye units, scale about the eye-pair centre.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EyePose {
    pub tx: f32,
    pub ty: f32,
    pub sx: f32,
    pub sy: f32,
}

impl EyePose {
    pub const NEUTRAL: Self = Self { tx: 0.0, ty: 0.0, sx: 1.0, sy: 1.0 };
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
    let neutral = EyePose::NEUTRAL;
    let look = |eyes, pose, overlays| StateLook { eyes, pose, overlays, desaturate: 0.0 };
    match state {
        MascotState::Idle => look(EyeVariant::Open, neutral, &[]),
        MascotState::Starting => look(EyeVariant::Open, EyePose { tx: 0.0, ty: 1.8, sx: 1.0, sy: 0.42 }, &[Dots]),
        MascotState::Running => look(EyeVariant::Open, EyePose { tx: 0.0, ty: 3.4, sx: 1.0, sy: 0.86 }, &[Bubbles]),
        MascotState::WaitingPermission => {
            look(EyeVariant::Open, EyePose { tx: 0.0, ty: -0.5, sx: 1.16, sy: 1.16 }, &[Halo, Alert])
        }
        MascotState::Error => look(EyeVariant::Error, neutral, &[Sweat]),
        MascotState::Stopped => StateLook { desaturate: 0.8, ..look(EyeVariant::Closed, neutral, &[]) },
        MascotState::Done => look(EyeVariant::Happy, neutral, &[Sparkles]),
        MascotState::Sleeping => look(EyeVariant::Closed, neutral, &[]),
        MascotState::Reading => look(EyeVariant::Open, EyePose { tx: -2.5, ty: 3.0, sx: 1.0, sy: 0.9 }, &[]),
        MascotState::Thinking => look(EyeVariant::Open, EyePose { tx: 2.2, ty: -2.8, sx: 1.0, sy: 0.96 }, &[Dots]),
        MascotState::Writing => look(EyeVariant::Open, EyePose { tx: 0.0, ty: 3.5, sx: 1.0, sy: 0.9 }, &[]),
        MascotState::Working(WorkKind::Reading) => {
            look(EyeVariant::Open, EyePose { tx: 0.0, ty: 1.2, sx: 1.0, sy: 0.92 }, &[])
        }
        MascotState::Working(WorkKind::Editing) => {
            look(EyeVariant::Open, EyePose { tx: 0.0, ty: 3.4, sx: 1.0, sy: 0.88 }, &[])
        }
        MascotState::Working(WorkKind::Running) => {
            look(EyeVariant::Open, EyePose { tx: 0.0, ty: 2.6, sx: 1.0, sy: 0.9 }, &[Bubbles])
        }
        MascotState::Reacting(r) => super::reactions::look(r),
    }
}
