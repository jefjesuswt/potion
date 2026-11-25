use gpui_kit::{rgb, Hsla, Keystroke};

/// Maps a GPUI `Keystroke` into the corresponding VT100/ANSI input sequence.
pub fn keystroke_to_ansi(ks: &Keystroke, app_cursor: bool) -> Option<String> {
    if ks.modifiers.control {
        if let Some(ch) = ks.key.chars().next() {
            if ks.key.len() == 1 && ch.is_ascii_alphabetic() {
                let code = (ch.to_ascii_lowercase() as u8) - b'a' + 1;
                return Some((code as char).to_string());
            }
        }
        if ks.key == "space" {
            return Some("\0".to_string());
        }
    }

    match ks.key.as_str() {
        "enter" => Some("\r".to_string()),
        "backspace" => Some("\x7f".to_string()),
        "tab" => Some("\t".to_string()),
        "escape" => Some("\x1b".to_string()),
        "up" => Some(if app_cursor { "\x1bOA" } else { "\x1b[A" }.to_string()),
        "down" => Some(if app_cursor { "\x1bOB" } else { "\x1b[B" }.to_string()),
        "right" => Some(if app_cursor { "\x1bOC" } else { "\x1b[C" }.to_string()),
        "left" => Some(if app_cursor { "\x1bOD" } else { "\x1b[D" }.to_string()),
        "home" => Some("\x1b[H".to_string()),
        "end" => Some("\x1b[F".to_string()),
        "pageup" => Some("\x1b[5~".to_string()),
        "pagedown" => Some("\x1b[6~".to_string()),
        "delete" => Some("\x1b[3~".to_string()),
        "space" => Some(" ".to_string()),
        _ => ks.key_char.clone().or_else(|| {
            (ks.key.chars().count() == 1 && !ks.modifiers.control && !ks.modifiers.alt)
                .then(|| ks.key.clone())
        }),
    }
}

/// Converts a `vt100::Color` (16-color, 256-color, or 24-bit RGB) into GPUI `Hsla`.
pub fn vt_color(color: vt100::Color, default_hex: u32) -> Hsla {
    match color {
        vt100::Color::Default => rgb(default_hex).into(),
        vt100::Color::Rgb(r, g, b) => {
            let hex = (u32::from(r) << 16) | (u32::from(g) << 8) | u32::from(b);
            rgb(hex).into()
        }
        vt100::Color::Idx(idx) => rgb(xterm_256_hex(idx)).into(),
    }
}

fn xterm_256_hex(idx: u8) -> u32 {
    const BASE16: [u32; 16] = [
        0x1E1F22, 0xE0444E, 0x2F9E5F, 0xF2B036, 0x1F7FE0, 0x8B55D6, 0x11968A, 0xD0D4DA,
        0x6E7480, 0xFF8880, 0x6FD087, 0xF7C15F, 0x7FB7FF, 0xD23F94, 0x56D4C8, 0xFFFFFF,
    ];
    if idx < 16 {
        return BASE16[idx as usize];
    }
    if idx < 232 {
        let n = idx - 16;
        let step = |v: u8| if v == 0 { 0u32 } else { 55 + u32::from(v) * 40 };
        let r = step(n / 36);
        let g = step((n % 36) / 6);
        let b = step(n % 6);
        return (r << 16) | (g << 8) | b;
    }
    let gray = 8 + u32::from(idx - 232) * 10;
    (gray << 16) | (gray << 8) | gray
}
