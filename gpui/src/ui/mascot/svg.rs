//! Builds a still frame of a mascot as a full-colour SVG (PORTING.md layer order, reduced-motion overlays).
//! Overlays and hats may leave the 100×100 box, so the SVG's viewBox is padded by [`PAD_X`]/[`PAD_TOP`]/[`PAD_BOTTOM`].
use super::anchors::{hat_anchor, neck_anchor, Anchor};
use super::outfit::{hat_art, neck_art, Outfit, OutfitLayer};
use super::spec::{state_look, tier, ui, EyeVariant, MascotState, Overlay, PaletteColor, Shape, Shine};
use std::fmt::Write as _;

pub const PAD_X: f32 = 14.0;
pub const PAD_TOP: f32 = 30.0;
pub const PAD_BOTTOM: f32 = 14.0;
pub const VIEW_W: f32 = 100.0 + 2.0 * PAD_X;
pub const VIEW_H: f32 = 100.0 + PAD_TOP + PAD_BOTTOM;
/// The SVG is rasterised at this many pixels per logical pixel so it stays crisp on HiDPI screens.
pub const RASTER_SCALE: f32 = 2.0;

/// Compose draws eyes a bit larger than the web engine so expressions read (`EYE_SIZE`).
const EYE_SIZE: f32 = 1.3;
const EYE_RX: f32 = 4.4;
const EYE_RY: f32 = 6.6;
const EYE_STROKE: f32 = 4.2;
const EYE_CLOSED: &str = "M-5 0.5Q0 3.5 5 0.5";
const EYE_HAPPY: &str = "M-5 2.5Q0 -4.5 5 2.5";
const EYE_ERROR_L: &str = "M-3.5 -4.5L3 0L-3.5 4.5";
const EYE_ERROR_R: &str = "M3.5 -4.5L-3 0L3.5 4.5";
const SWEAT: &str = "M0 -5C2.6 -1.6 3.6 0.4 3.6 2A3.6 3.6 0 0 1 -3.6 2C-3.6 0.4 -2.6 -1.6 0 -5Z";
const STAR: &str = "M-0.45 -5.89Q0 -7 0.45 -5.89L1.63 -2.97Q1.82 -2.51 2.32 -2.47L5.46 -2.25Q6.66 -2.16 5.74 -1.39L3.33 0.64Q2.95 0.96 3.07 1.45L3.82 4.49Q4.11 5.66 3.09 5.03L0.42 3.36Q0 3.1 -0.42 3.36L-3.09 5.03Q-4.11 5.66 -3.82 4.49L-3.07 1.45Q-2.95 0.96 -3.33 0.64L-5.74 -1.39Q-6.66 -2.16 -5.46 -2.25L-2.32 -2.47Q-1.82 -2.51 -1.63 -2.97Z";

/// Everything that decides how one mascot frame looks.
pub struct MascotSpec<'a> {
    pub shape: &'a Shape,
    pub color: &'a PaletteColor,
    pub state: MascotState,
    pub size_px: f32,
    pub dark: bool,
    pub primary: bool,
    pub outfit: Outfit,
}

fn hex(c: u32) -> String {
    format!("#{c:06X}")
}

/// Plain sRGB lerp (PORTING.md allows it for the stopped body colour).
pub fn lerp_rgb(a: u32, b: u32, t: f32) -> u32 {
    let ch = |c: u32, s: u32| ((c >> s) & 0xFF) as f32;
    [16, 8, 0].iter().fold(0, |acc, &s| {
        let v = ch(a, s) + (ch(b, s) - ch(a, s)) * t;
        acc | ((v.round() as u32) << s)
    })
}

/// The body colour after the state's desaturation (stopped drains toward grey).
pub fn body_fill(spec: &MascotSpec) -> u32 {
    let look = state_look(spec.state);
    let fill = spec.color.fill(spec.dark);
    if look.desaturate > 0.0 { lerp_rgb(fill, ui::stop_gray(spec.dark), look.desaturate) } else { fill }
}

pub fn build_svg(spec: &MascotSpec) -> String {
    let sh = spec.shape;
    let t = tier(spec.size_px);
    let look = state_look(spec.state);
    let fill = hex(spec.color.fill(spec.dark));
    let body = hex(body_fill(spec));
    let eye = hex(spec.color.eye(spec.dark));
    let ring = hex(ui::ring(spec.dark));
    let has = |o: Overlay| look.overlays.contains(&o);
    let (w, h) = (spec.size_px * VIEW_W / 100.0 * RASTER_SCALE, spec.size_px * VIEW_H / 100.0 * RASTER_SCALE);

    let mut s = String::with_capacity(4096);
    let _ = write!(
        s,
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="{} {} {VIEW_W} {VIEW_H}" width="{}" height="{}">"#,
        -PAD_X, -PAD_TOP, w.ceil(), h.ceil()
    );
    if has(Overlay::Halo) {
        let (x, y, r) = sh.halo;
        let sw = if t.small { 5.0 } else { 3.0 };
        let _ = write!(s, r#"<circle cx="{x}" cy="{y}" r="{r}" fill="none" stroke="{fill}" stroke-width="{sw}" opacity="0.35"/>"#);
    }
    // Body, satellite and glass shine.
    let _ = write!(s, r#"<path d="{}" fill="{body}"/>"#, sh.body);
    if let Some(sat) = sh.satellite {
        let _ = write!(s, r#"<path d="{sat}" fill="{body}"/>"#);
    }
    if t.shine {
        match sh.shine {
            Shine::Stroke { d, width } => {
                let _ = write!(s, r#"<path d="{d}" fill="none" stroke="{eye}" stroke-width="{width}" stroke-linecap="round" opacity="0.3"/>"#);
            }
            Shine::Fill { d } => {
                let _ = write!(s, r#"<path d="{d}" fill="{eye}" opacity="0.3"/>"#);
            }
        }
    }
    outfit(&mut s, neck_art(spec.outfit.neck), neck_anchor(sh));
    eyes(&mut s, spec, &eye);
    if has(Overlay::Sweat) {
        let _ = write!(s, r#"<path d="{SWEAT}" fill="{eye}" opacity="0.9" transform="translate({} {})"/>"#, sh.sweat.0, sh.sweat.1);
    }
    outfit(&mut s, hat_art(spec.outfit.hat), hat_anchor(sh));
    if has(Overlay::Bubbles) {
        let _ = write!(
            s,
            r#"<g transform="translate({} {}) scale({})" fill="{fill}"><circle cx="-3" cy="-6" r="3.4"/><circle cx="3.5" cy="-13" r="2.5"/></g>"#,
            sh.emit.0, sh.emit.1, t.cue_scale
        );
    }
    let cue = format!(r#"transform="translate({} {}) scale({})""#, sh.cue.0, sh.cue.1, t.cue_scale);
    if has(Overlay::Dots) {
        let _ = write!(
            s,
            r#"<g {cue} fill="{fill}" opacity="0.8"><circle cx="-8.5" r="3.8"/><circle r="3.8"/><circle cx="8.5" r="3.8"/></g>"#
        );
    }
    if has(Overlay::Alert) {
        let _ = write!(
            s,
            r#"<g {cue}><circle r="12.5" fill="{}" stroke="{ring}" stroke-width="3.5"/><path d="M0 -6V1" stroke="{ink}" stroke-width="3.6" stroke-linecap="round"/><circle cy="6" r="2" fill="{ink}"/></g>"#,
            hex(ui::ALERT),
            ink = hex(ui::ALERT_INK)
        );
    }
    if spec.primary {
        let _ = write!(
            s,
            r#"<g transform="translate(83 84) scale({})"><circle r="12.5" fill="{}" stroke="{ring}" stroke-width="3.5"/><path d="{STAR}" fill="{}" transform="scale(1.12)"/></g>"#,
            t.badge_scale,
            hex(ui::badge(spec.dark)),
            hex(ui::STAR)
        );
    }
    s.push_str("</svg>");
    s
}

fn eyes(s: &mut String, spec: &MascotSpec, eye: &str) {
    let e = &spec.shape.eyes;
    let t = tier(spec.size_px);
    let look = state_look(spec.state);
    let es = e.scale * t.eye_boost * EYE_SIZE;
    let g = e.gap / 2.0;
    let alpha = if spec.state == MascotState::Stopped { 0.85 } else { 1.0 };
    let _ = write!(s, r#"<g transform="translate({} {}) scale({es})" opacity="{alpha}">"#, e.x, e.y);
    let stroke = |d: &str, x: f32| {
        format!(
            r#"<path d="{d}" transform="translate({x} 0)" fill="none" stroke="{eye}" stroke-width="{}" stroke-linecap="round" stroke-linejoin="round"/>"#,
            EYE_STROKE * t.stroke_boost
        )
    };
    match look.eyes {
        EyeVariant::Open => {
            let p = look.pose;
            let _ = write!(
                s,
                r#"<g transform="translate({} {}) scale({} {})" fill="{eye}"><ellipse cx="{}" rx="{EYE_RX}" ry="{EYE_RY}"/><ellipse cx="{g}" rx="{EYE_RX}" ry="{EYE_RY}"/></g>"#,
                p.tx, p.ty, p.sx, p.sy, -g
            );
        }
        EyeVariant::Closed => s.push_str(&(stroke(EYE_CLOSED, -g) + &stroke(EYE_CLOSED, g))),
        EyeVariant::Happy => s.push_str(&(stroke(EYE_HAPPY, -g) + &stroke(EYE_HAPPY, g))),
        EyeVariant::Error => s.push_str(&(stroke(EYE_ERROR_L, -g) + &stroke(EYE_ERROR_R, g))),
    }
    s.push_str("</g>");
}

fn outfit(s: &mut String, layers: &[OutfitLayer], at: Anchor) {
    if layers.is_empty() {
        return;
    }
    let _ = write!(s, r#"<g transform="translate({} {}) scale({})">"#, at.x, at.y, at.scale);
    for l in layers {
        let c = hex(l.color);
        if l.stroke > 0.0 {
            let _ = write!(
                s,
                r#"<path d="{}" fill="none" stroke="{c}" stroke-width="{}" stroke-linecap="round" stroke-linejoin="round"/>"#,
                l.d, l.stroke
            );
        } else {
            let _ = write!(s, r#"<path d="{}" fill="{c}"/>"#, l.d);
        }
    }
    s.push_str("</g>");
}
