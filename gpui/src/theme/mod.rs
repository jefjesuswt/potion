pub mod pref;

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

/// Paints gpui-component widgets (Button, Input, List…) with Potion tokens.
/// Without this they keep the library's light theme over our dark surfaces.
pub fn apply_component_theme(dark: bool, cx: &mut App) {
    use gpui_kit::component::theme::{Theme, ThemeMode};
    let mode = if dark { ThemeMode::Dark } else { ThemeMode::Light };
    Theme::change(mode, None, cx);
    let p = theme_colors(dark);
    // A second update: `change` reloads the registered palette over any edit made alongside it.
    Theme::update(cx, |theme| {
        theme.font_family = FONT_UI.into();
        theme.mono_font_family = FONT_MONO.into();
        let t = &mut theme.colors;
        t.background = p.bg;
        t.foreground = p.fg;
        t.border = p.border;
        t.input = p.border;
        t.ring = p.focus;
        t.caret = p.fg;
        t.muted = p.surface2;
        t.muted_foreground = p.muted;
        t.accent = p.surface3;
        t.accent_foreground = p.fg;
        t.primary = p.primary;
        t.primary_hover = p.primary.opacity(0.9);
        t.primary_active = p.primary.opacity(0.8);
        t.primary_foreground = p.on_primary;
        t.secondary = p.surface2;
        t.secondary_hover = p.surface3;
        t.secondary_active = p.surface3;
        t.secondary_foreground = p.fg;
        t.popover = p.surface;
        t.popover_foreground = p.fg;
        t.list = p.surface;
        t.list_hover = p.surface2;
        t.list_active = p.surface3;
        t.sidebar = p.surface;
        t.sidebar_foreground = p.fg;
        t.sidebar_border = p.border;
        t.title_bar = p.surface;
        t.danger = p.err;
        t.info = p.info;
        t.success = p.ok;
    });
}

/// UI font: Google Sans, by the user's choice. It isn't redistributable, so it comes from the system;
/// where it's missing GPUI falls back to the system sans. Mono fonts are bundled (names inside the .ttf).
pub const FONT_UI: &str = "Google Sans";
/// The one text size of the app (2026-11-29: the user asked for a single size, no big titles).
/// Hierarchy comes from color and `FontWeight::MEDIUM`, never from size. `kit_rule_test` enforces it.
pub const TEXT_SIZE: gpui_kit::Pixels = gpui_kit::px(13.0);
pub const FONT_MONO: &str = "JetBrainsMonoNL Nerd Font";
pub const FONT_TERMINAL: &str = "JetBrainsMono Nerd Font Mono";

/// Registers the bundled JetBrains Mono and Nerd Mono fonts into GPUI's text system.
pub fn register_fonts(cx: &mut App) {
    let fonts = vec![
        Cow::Borrowed(include_bytes!("../../assets/fonts/jetbrains_mono.ttf").as_slice()),
        Cow::Borrowed(include_bytes!("../../assets/fonts/nerd_mono.ttf").as_slice()),
    ];
    if let Err(err) = cx.text_system().add_fonts(fonts) {
        eprintln!("Warning: failed to register bundled fonts: {err}");
    }
    // A wrong family name silently falls back to the system sans (it happened: Google Sans instead of Inter).
    let names = cx.text_system().all_font_names();
    for family in [FONT_UI, FONT_MONO, FONT_TERMINAL] {
        if !names.iter().any(|n| n == family) {
            eprintln!("Warning: bundled font family {family:?} is not available");
        }
    }
}

