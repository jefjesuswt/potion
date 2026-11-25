use gpui_kit::{rgb, App, Hsla};
use std::borrow::Cow;

/// Exact color tokens from `PotionColors.kt` (`design/prototypes/assets/potion.css`).
#[derive(Debug, Clone, Copy)]
pub struct PotionColors {
    pub bg: Hsla,
    pub surface: Hsla,
    pub surface2: Hsla,
    pub surface3: Hsla,
    pub fg: Hsla,
    pub muted: Hsla,
    pub border: Hsla,
    pub primary: Hsla,
    pub on_primary: Hsla,
    pub bubble_me: Hsla,
    pub on_bubble_me: Hsla,
    pub ok: Hsla,
    pub ok_bg: Hsla,
    pub info: Hsla,
    pub info_bg: Hsla,
    pub warn: Hsla,
    pub warn_bg: Hsla,
    pub warn_fill: Hsla,
    pub err: Hsla,
    pub err_bg: Hsla,
    pub orange: Hsla,
    pub focus: Hsla,
    pub is_dark: bool,
}

fn c(hex: u32) -> Hsla {
    rgb(hex).into()
}

pub fn light_colors() -> PotionColors {
    PotionColors {
        bg: c(0xF3F4F6),
        surface: c(0xFFFFFF),
        surface2: c(0xECEEF0),
        surface3: c(0xE0E2E5),
        fg: c(0x17181B),
        muted: c(0x585B61),
        border: c(0xDEE0E3),
        primary: c(0x0E0F12),
        on_primary: c(0xFCFCFC),
        bubble_me: c(0x17181B),
        on_bubble_me: c(0xF8F8F8),
        ok: c(0x137738),
        ok_bg: c(0xDCF7E1),
        info: c(0x145EC1),
        info_bg: c(0xE2F0FF),
        warn: c(0x8A5100),
        warn_bg: c(0xFFEECB),
        warn_fill: c(0xF2B036),
        err: c(0xBE2323),
        err_bg: c(0xFFE9E5),
        orange: c(0xC2410C),
        focus: c(0x276ED2),
        is_dark: false,
    }
}

pub fn dark_colors() -> PotionColors {
    PotionColors {
        bg: c(0x0B0C0E),
        surface: c(0x141517),
        surface2: c(0x1E1F22),
        surface3: c(0x2B2D30),
        fg: c(0xEDEEF1),
        muted: c(0xA1A5AB),
        border: c(0x26282B),
        primary: c(0xF1F2F4),
        on_primary: c(0x0E0F12),
        bubble_me: c(0x313337),
        on_bubble_me: c(0xF5F5F5),
        ok: c(0x6FD087),
        ok_bg: c(0x1A3520),
        info: c(0x7FB7FF),
        info_bg: c(0x1A2E4C),
        warn: c(0xF7C15F),
        warn_bg: c(0x422B06),
        warn_fill: c(0xF2B036),
        err: c(0xFF8880),
        err_bg: c(0x4E201E),
        orange: c(0xFF9A52),
        focus: c(0x7FB7FF),
        is_dark: true,
    }
}

pub fn theme_colors(dark: bool) -> PotionColors {
    if dark {
        dark_colors()
    } else {
        light_colors()
    }
}

/// Registers Inter, JetBrains Mono, and Nerd Mono bundled fonts into GPUI's text system.
pub fn register_fonts(cx: &mut App) {
    let fonts = vec![
        Cow::Borrowed(include_bytes!("../../assets/fonts/inter_variable.ttf").as_slice()),
        Cow::Borrowed(include_bytes!("../../assets/fonts/jetbrains_mono.ttf").as_slice()),
        Cow::Borrowed(include_bytes!("../../assets/fonts/nerd_mono.ttf").as_slice()),
    ];
    if let Err(err) = cx.text_system().add_fonts(fonts) {
        eprintln!("Warning: failed to register bundled fonts: {err}");
    }
}
