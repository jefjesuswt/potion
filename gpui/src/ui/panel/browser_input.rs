//! GPUI input → CDP input for the shared browser (keys by DOM name, mouse in page CSS px).
use gpui_kit::{Bounds, Keystroke, Modifiers, MouseButton, Pixels, Point};

/// CDP modifier bits: Alt=1, Ctrl=2, Meta=4, Shift=8.
pub fn cdp_modifiers(m: &Modifiers) -> u8 {
    (m.alt as u8) | (m.control as u8) << 1 | (m.platform as u8) << 2 | (m.shift as u8) << 3
}

/// A key for `browser.key`: its DOM `key` and, if it types something, the text.
pub fn key_payload(ks: &Keystroke) -> Option<(String, Option<String>)> {
    let named = match ks.key.as_str() {
        "enter" => "Enter",
        "backspace" => "Backspace",
        "tab" => "Tab",
        "escape" => "Escape",
        "delete" => "Delete",
        "left" => "ArrowLeft",
        "up" => "ArrowUp",
        "right" => "ArrowRight",
        "down" => "ArrowDown",
        "home" => "Home",
        "end" => "End",
        "pageup" => "PageUp",
        "pagedown" => "PageDown",
        "space" => return Some((" ".into(), Some(" ".into()))),
        _ => "",
    };
    if !named.is_empty() {
        return Some((named.into(), None));
    }
    let typed = ks.key_char.clone().or_else(|| (ks.key.chars().count() == 1).then(|| ks.key.clone()))?;
    Some((typed.clone(), Some(typed)))
}

pub fn cdp_button(b: MouseButton) -> &'static str {
    match b {
        MouseButton::Left => "left",
        MouseButton::Right => "right",
        MouseButton::Middle => "middle",
        _ => "none",
    }
}

/// Window position → page coordinates, given where the frame is painted and the page size it shows.
pub fn page_point(pos: Point<Pixels>, bounds: Bounds<Pixels>, page_w: f32, page_h: f32) -> (f64, f64) {
    let (bw, bh) = (f32::from(bounds.size.width).max(1.0), f32::from(bounds.size.height).max(1.0));
    let x = (f32::from(pos.x) - f32::from(bounds.origin.x)).clamp(0.0, bw) * page_w / bw;
    let y = (f32::from(pos.y) - f32::from(bounds.origin.y)).clamp(0.0, bh) * page_h / bh;
    (f64::from(x.round()), f64::from(y.round()))
}
