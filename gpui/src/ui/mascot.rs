use crate::protocol::models::SessionState;
use crate::theme::theme_colors;
use gpui_kit::{
    div, pulsating_between, px, rgb, Animation, AnimationExt as _, AnyElement, ElementId, Hsla,
    IntoElement, ParentElement, SharedString, Styled,
};
use std::time::Duration;

struct PaletteEntry {
    fill: u32,
    eye: u32,
    fill_dark: u32,
    eye_dark: u32,
}

fn palette_entry(color_id: Option<&str>) -> PaletteEntry {
    match color_id.unwrap_or("ink") {
        "slate" => PaletteEntry { fill: 0x6E7480, eye: 0xFFFFFF, fill_dark: 0x6E7480, eye_dark: 0xFFFFFF },
        "berry" | "red" => PaletteEntry { fill: 0xE0444E, eye: 0xFFFFFF, fill_dark: 0xE0444E, eye_dark: 0xFFFFFF },
        "ember" => PaletteEntry { fill: 0xE5600F, eye: 0xFFFFFF, fill_dark: 0xE5600F, eye_dark: 0xFFFFFF },
        "honey" | "amber" => PaletteEntry { fill: 0xBB8209, eye: 0xFFFFFF, fill_dark: 0xBB8209, eye_dark: 0xFFFFFF },
        "moss" => PaletteEntry { fill: 0x2F9E5F, eye: 0xFFFFFF, fill_dark: 0x2F9E5F, eye_dark: 0xFFFFFF },
        "teal" => PaletteEntry { fill: 0x11968A, eye: 0xFFFFFF, fill_dark: 0x11968A, eye_dark: 0xFFFFFF },
        "azure" => PaletteEntry { fill: 0x1F7FE0, eye: 0xFFFFFF, fill_dark: 0x1F7FE0, eye_dark: 0xFFFFFF },
        "violet" | "purple" => PaletteEntry { fill: 0x8B55D6, eye: 0xFFFFFF, fill_dark: 0x8B55D6, eye_dark: 0xFFFFFF },
        "orchid" => PaletteEntry { fill: 0xD23F94, eye: 0xFFFFFF, fill_dark: 0xD23F94, eye_dark: 0xFFFFFF },
        _ => PaletteEntry { fill: 0x23262B, eye: 0xFFFFFF, fill_dark: 0xE9E6DF, eye_dark: 0x23262B },
    }
}

pub fn mascot_fill(color_id: Option<&str>, dark: bool) -> Hsla {
    let e = palette_entry(color_id);
    rgb(if dark { e.fill_dark } else { e.fill }).into()
}

/// Mascot avatar with expressive eyes and subtle animation for active session states.
pub fn mascot_avatar(
    color_id: Option<&str>,
    size_px: f32,
    dark: bool,
    status: Option<SessionState>,
) -> impl IntoElement {
    let e = palette_entry(color_id);
    let fill: Hsla = rgb(if dark { e.fill_dark } else { e.fill }).into();
    let base_eye: Hsla = rgb(if dark { e.eye_dark } else { e.eye }).into();
    let c = theme_colors(dark);

    let eye_w = (size_px * 0.14).max(2.0);
    let base_eye_h = (size_px * 0.22).max(3.0);
    let eye_gap = (size_px * 0.16).max(2.0);
    let badge_sz = (size_px * 0.34).max(6.0);

    let (eye_color, eye_h, body_opacity) = match status {
        Some(SessionState::WaitingPermission) => (c.warn, base_eye_h * 1.1, 1.0),
        Some(SessionState::Error) => (c.err, (base_eye_h * 0.55).max(2.0), 1.0),
        Some(SessionState::Queued) => (base_eye, (base_eye_h * 0.7).max(2.0), 0.92),
        Some(SessionState::Stopped) => (base_eye, (base_eye_h * 0.55).max(2.0), 0.7),
        _ => (base_eye, base_eye_h, 1.0),
    };

    let badge_spec = status.and_then(|st| match st {
        SessionState::Running | SessionState::Starting => Some((c.ok, Some(1400u64))),
        SessionState::WaitingPermission => Some((c.warn_fill, Some(900u64))),
        SessionState::Error => Some((c.err, None)),
        SessionState::Queued => Some((c.info, None)),
        SessionState::Idle | SessionState::Stopped => None,
    });

    let key_base = SharedString::from(format!(
        "mascot_{}_{}_{}",
        color_id.unwrap_or("ink"),
        size_px as u32,
        status.map(|s| format!("{s:?}")).unwrap_or_else(|| "none".into()),
    ));

    let badge: Option<AnyElement> = badge_spec.map(|(bc, pulse_ms)| {
        let dot = div()
            .absolute()
            .right(px(-1.0))
            .bottom(px(-1.0))
            .w(px(badge_sz))
            .h(px(badge_sz))
            .rounded_full()
            .bg(bc)
            .border_1()
            .border_color(c.surface);

        if let Some(ms) = pulse_ms {
            dot.with_animation(
                ElementId::Name(SharedString::from(format!("{key_base}_badge"))),
                Animation::new(Duration::from_millis(ms))
                    .repeat_synced()
                    .with_easing(pulsating_between(0.4, 1.0)),
                |el, alpha| el.opacity(alpha),
            )
            .into_any_element()
        } else {
            dot.into_any_element()
        }
    });

    let body = div()
        .relative()
        .flex_none()
        .w(px(size_px))
        .h(px(size_px))
        .rounded(px(size_px * 0.34))
        .bg(fill)
        .opacity(body_opacity)
        .flex()
        .items_center()
        .justify_center()
        .gap(px(eye_gap))
        .child(div().w(px(eye_w)).h(px(eye_h)).rounded_full().bg(eye_color))
        .child(div().w(px(eye_w)).h(px(eye_h)).rounded_full().bg(eye_color))
        .children(badge);

    if matches!(
        status,
        Some(SessionState::Running | SessionState::Starting)
    ) {
        body.with_animation(
            ElementId::Name(SharedString::from(format!("{key_base}_body"))),
            Animation::new(Duration::from_millis(1600))
                .repeat_synced()
                .with_easing(pulsating_between(0.84, 1.0)),
            |el, alpha| el.opacity(alpha),
        )
        .into_any_element()
    } else {
        body.into_any_element()
    }
}
