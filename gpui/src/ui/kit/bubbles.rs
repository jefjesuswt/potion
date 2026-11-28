//! Chat bubbles (Compose `UserBubble`, `AgentBubble`), shared by the session chat and the debate.
use crate::theme::PotionColors;
use gpui_kit::{div, px, Div, IntoElement, ParentElement, Styled};

/// Your message: right-aligned `bubble_me` bubble at most `max_w` wide.
pub fn user_bubble(text: impl IntoElement, max_w: f32, c: PotionColors) -> Div {
    div()
        .flex()
        .justify_end()
        .child(div().max_w(px(max_w)).px(px(16.0)).py(px(10.0)).rounded(px(20.0)).bg(c.bubble_me).text_color(c.on_bubble_me).child(text))
}

/// The agent's text (usually markdown) across the column; `framed` puts it on a `surface` bubble (debate turns).
pub fn agent_bubble(content: impl IntoElement, framed: bool, c: PotionColors) -> Div {
    let d = div().w_full().flex().flex_col().gap(px(4.0)).child(content);
    if framed { d.px(px(14.0)).py(px(10.0)).rounded(px(20.0)).bg(c.surface) } else { d }
}
