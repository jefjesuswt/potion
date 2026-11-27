//! Stroke icons of the Compose client (`PotionIcons`, 24×24, stroke 1.8), served as SVG masks.
//! Generated from `app/ui/.../components/Icons.kt` plus GPUI-only glyphs; SVGs live in `gpui/assets/icons/`.
use gpui_kit::{px, svg, AssetSource, Hsla, Result, SharedString, Styled, Svg};
use std::borrow::Cow;

const PREFIX: &str = "potion/icons/";

pub const ICONS: &[(&str, &[u8])] = &[
    ("back", include_bytes!("../../assets/icons/back.svg")),
    ("bell", include_bytes!("../../assets/icons/bell.svg")),
    ("board", include_bytes!("../../assets/icons/board.svg")),
    ("brain", include_bytes!("../../assets/icons/brain.svg")),
    ("chat", include_bytes!("../../assets/icons/chat.svg")),
    ("check", include_bytes!("../../assets/icons/check.svg")),
    ("chevron-down", include_bytes!("../../assets/icons/chevron-down.svg")),
    ("chevron-right", include_bytes!("../../assets/icons/chevron-right.svg")),
    ("chevron-up", include_bytes!("../../assets/icons/chevron-up.svg")),
    ("clock", include_bytes!("../../assets/icons/clock.svg")),
    ("close", include_bytes!("../../assets/icons/close.svg")),
    ("copy", include_bytes!("../../assets/icons/copy.svg")),
    ("diff", include_bytes!("../../assets/icons/diff.svg")),
    ("edit", include_bytes!("../../assets/icons/edit.svg")),
    ("external", include_bytes!("../../assets/icons/external.svg")),
    ("file", include_bytes!("../../assets/icons/file.svg")),
    ("flask", include_bytes!("../../assets/icons/flask.svg")),
    ("folder", include_bytes!("../../assets/icons/folder.svg")),
    ("image", include_bytes!("../../assets/icons/image.svg")),
    ("layers", include_bytes!("../../assets/icons/layers.svg")),
    ("lock", include_bytes!("../../assets/icons/lock.svg")),
    ("map", include_bytes!("../../assets/icons/map.svg")),
    ("monitor", include_bytes!("../../assets/icons/monitor.svg")),
    ("panel", include_bytes!("../../assets/icons/panel.svg")),
    ("plug", include_bytes!("../../assets/icons/plug.svg")),
    ("plus", include_bytes!("../../assets/icons/plus.svg")),
    ("queue", include_bytes!("../../assets/icons/queue.svg")),
    ("refresh", include_bytes!("../../assets/icons/refresh.svg")),
    ("repo", include_bytes!("../../assets/icons/repo.svg")),
    ("search", include_bytes!("../../assets/icons/search.svg")),
    ("send", include_bytes!("../../assets/icons/send.svg")),
    ("settings", include_bytes!("../../assets/icons/settings.svg")),
    ("shield", include_bytes!("../../assets/icons/shield.svg")),
    ("stop", include_bytes!("../../assets/icons/stop.svg")),
    ("terminal", include_bytes!("../../assets/icons/terminal.svg")),
    ("user", include_bytes!("../../assets/icons/user.svg")),
    ("video", include_bytes!("../../assets/icons/video.svg")),
    ("wifi-off", include_bytes!("../../assets/icons/wifi-off.svg")),
];

/// A Potion icon tinted with `color`; `name` is one of [`ICONS`].
pub fn icon(name: &'static str, size: f32, color: Hsla) -> Svg {
    svg().path(format!("{PREFIX}{name}.svg")).size(px(size)).flex_none().text_color(color)
}

/// Serves Potion icons and falls back to gpui-kit's bundled assets.
pub struct PotionAssets;

impl AssetSource for PotionAssets {
    fn load(&self, path: &str) -> Result<Option<Cow<'static, [u8]>>> {
        if let Some(name) = path.strip_prefix(PREFIX).and_then(|p| p.strip_suffix(".svg")) {
            return Ok(ICONS.iter().find(|(n, _)| *n == name).map(|(_, bytes)| Cow::Borrowed(*bytes)));
        }
        gpui_kit::assets::Assets.load(path)
    }

    fn list(&self, path: &str) -> Result<Vec<SharedString>> {
        let mut all = gpui_kit::assets::Assets.list(path)?;
        all.extend(
            ICONS
                .iter()
                .map(|(n, _)| format!("{PREFIX}{n}.svg"))
                .filter(|p| p.starts_with(path))
                .map(SharedString::from),
        );
        Ok(all)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_potion_icons_and_falls_back() {
        assert!(PotionAssets.load("potion/icons/board.svg").unwrap().is_some());
        assert!(PotionAssets.load("potion/icons/nope.svg").unwrap().is_none());
        assert!(PotionAssets.list("potion/icons/").unwrap().len() >= ICONS.len());
    }
}

/// Round 32 px icon button (Compose `RoundIconButton`): send, stop, steer.
pub fn round_icon_button(id: &'static str, glyph: &'static str, bg: Hsla, fg: Hsla) -> gpui_kit::Stateful<gpui_kit::Div> {
    use gpui_kit::{div, px, InteractiveElement, ParentElement, Styled};
    div().id(id).size(px(32.0)).flex_none().rounded_full().bg(bg).cursor_pointer().flex().items_center().justify_center().child(icon(glyph, 16.0, fg))
}
