//! Settings modal overlay: centered card over a 50% black backdrop, closed with ✕, Esc or backdrop click.
use crate::i18n::tr;
use gpui_kit::component::label::Label;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::{icon_button, IconFill};
use crate::ui::settings::{render_settings_content, render_settings_nav, SettingsHost};
use gpui_kit::{
    black, div, px, relative, Context, FocusHandle, FontWeight, InteractiveElement, IntoElement,
    KeyDownEvent, MouseButton, ParentElement, StatefulInteractiveElement, Styled,
};

pub fn render_settings_modal<V: SettingsHost>(
    host: &V,
    state: &AppState,
    focus: &FocusHandle,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);

    let header = div()
        .flex_none()
        .flex()
        .items_center()
        .justify_between()
        .px(px(20.0))
        .py(px(14.0))
        .border_b_1()
        .border_color(c.border)
        .child(Label::new(tr("Settings")).text_base().font_weight(FontWeight::SEMIBOLD).text_color(c.fg))
        .child(
            icon_button("settings_close", "close", 32.0, IconFill::Ghost, false, c)
                .on_click(cx.listener(|v, _, _, cx| v.on_close_settings(cx))),
        );

    let body = div()
        .flex_1()
        .min_h_0()
        .w_full()
        .flex()
        .child(render_settings_nav(state, cx))
        .child(render_settings_content(host, state, cx));

    let card = div()
        .id("settings_modal_card")
        .w_full()
        .max_w(px(1100.0))
        .h(relative(0.85))
        .max_h(relative(0.85))
        .rounded(px(16.0))
        .bg(c.surface)
        .text_color(c.fg)
        .border_1()
        .border_color(c.border)
        .shadow_lg()
        .overflow_hidden()
        .flex()
        .flex_col()
        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
        .on_click(|_, _, cx| cx.stop_propagation())
        .child(header)
        .child(body);

    div()
        .id("settings_backdrop")
        .track_focus(focus)
        .absolute()
        .inset_0()
        .bg(black().opacity(0.5))
        .px(px(24.0))
        .flex()
        .items_center()
        .justify_center()
        .on_click(cx.listener(|v, _, _, cx| v.on_close_settings(cx)))
        .on_key_down(cx.listener(|v, e: &KeyDownEvent, _, cx| {
            if e.keystroke.key == "escape" {
                v.on_close_settings(cx);
                cx.stop_propagation();
            }
        }))
        .child(card)
}
