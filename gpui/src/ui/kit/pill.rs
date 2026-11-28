//! Status pill or tag (Compose `StatusPill(text, tone, size)`).
use crate::i18n::tr;
use crate::theme::PotionColors;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, Div, FontWeight, Hsla, ParentElement, SharedString, Styled};

/// What a pill or banner says about its subject; each tone maps to a text and a background colour.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tone {
    Neutral,
    Ok,
    Info,
    Warn,
    Err,
}

impl Tone {
    /// (text, background).
    pub fn colors(self, c: PotionColors) -> (Hsla, Hsla) {
        match self {
            Tone::Neutral => (c.fg, c.surface3),
            Tone::Ok => (c.ok, c.ok_bg),
            Tone::Info => (c.info, c.info_bg),
            Tone::Warn => (c.warn, c.warn_bg),
            Tone::Err => (c.err, c.err_bg),
        }
    }
}

/// `Normal` is 10×4 with 12 px text; `Small` is 8×2 with 11 px text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PillSize {
    Normal,
    Small,
}

pub fn pill(text: impl Into<SharedString>, tone: Tone, size: PillSize, c: PotionColors) -> Div {
    let (fg, bg) = tone.colors(c);
    let label = Label::new(text.into()).font_weight(FontWeight::SEMIBOLD).text_color(fg);
    let (label, x, y) = match size {
        PillSize::Normal => (label.text_xs(), 10.0, 4.0),
        PillSize::Small => (label.text_size(px(11.0)), 8.0, 2.0),
    };
    div().flex_none().px(px(x)).py(px(y)).rounded_full().bg(bg).child(label)
}

/// "Soon" tag for settings that are not editable yet.
pub fn soon_tag(c: PotionColors) -> Div {
    pill(tr("Soon"), Tone::Info, PillSize::Small, c)
}
