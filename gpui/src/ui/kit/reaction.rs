//! The reaction chip of the playful mode (docs/features/ludico.md): a short line in the bottom corner with
//! the persona's mascot (animated in `Full`, still in `Subtle`, none in `Off`). Not modal, no focus.
use crate::theme::theme_colors;
use crate::ui::mascot::{animated_mascot_for, mascot_for, MascotState};
use crate::protocol::persona::PersonaSummary;
use crate::ui::playful::Pick;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

const MASCOT_PX: f32 = 28.0;

/// The chip, already positioned in the bottom-right corner of its (relative) parent. `generation` keys
/// the animated mascot, so each reaction plays from the start.
pub fn reaction_chip(generation: u64, persona: Option<&PersonaSummary>, pick: &Pick, dark: bool) -> AnyElement {
    let c = theme_colors(dark);
    let mascot: Option<AnyElement> = pick.mascot.then(|| {
        let figure = match pick.action {
            Some(action) => {
                let key = format!("reaction:{generation}");
                animated_mascot_for(key, persona, MASCOT_PX, dark, MascotState::Reacting(action)).into_any_element()
            }
            None => mascot_for(persona, MASCOT_PX, dark, None).into_any_element(),
        };
        div().id("reaction_mascot").flex_none().child(figure).test_support().into_any_element()
    });
    div()
        .absolute()
        .right(px(20.0))
        .bottom(px(20.0))
        .child(
            div()
                .id("reaction_chip")
                .flex()
                .items_center()
                .gap(px(10.0))
                .px(px(14.0))
                .py(px(8.0))
                .rounded(px(999.0))
                .bg(c.surface2)
                .border_1()
                .border_color(c.border)
                .shadow_md()
                .children(mascot)
                .child(div().id("reaction_text").child(Label::new(SharedString::from(pick.text.clone())).text_color(c.fg)).test_support())
                .test_support(),
        )
        .into_any_element()
}
