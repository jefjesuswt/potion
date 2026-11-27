//! Settings pane after Compose `SettingsPane`: 232px nav column (title, search, sections) and the
//! selected section as a page on the right.
use crate::i18n::{tr, Lang};
use crate::protocol::models::PermissionDecision;
use crate::state::app_state::{AppState, SettingsSection};
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::phase4_inputs::Phase4Inputs;
use crate::ui::phase4_layout::page_header;
use crate::ui::settings_sections::render_section;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, Window,
};

pub trait SettingsHost: Sized + 'static {
    fn settings_inputs(&self) -> &Phase4Inputs;
    fn on_set_theme(&mut self, pref: crate::theme::pref::ThemePref, cx: &mut Context<Self>);
    fn on_set_language(&mut self, lang: Lang, cx: &mut Context<Self>);
    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>);
    fn on_edit_persona_page(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_save_user(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_refresh_pairing(&mut self, cx: &mut Context<Self>);
    fn on_pair(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_respond_permission(&mut self, request_id: String, decision: PermissionDecision, cx: &mut Context<Self>);
}

pub fn render_settings_area<V: SettingsHost>(host: &V, state: &AppState, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let current = state.settings_section;

    let nav = div()
        .w(px(232.0))
        .h_full()
        .flex_none()
        .bg(c.surface)
        .border_r_1()
        .border_color(c.border)
        .p(px(12.0))
        .flex()
        .flex_col()
        .gap(px(2.0))
        .child(div().pl(px(6.0)).py(px(4.0)).child(Label::new(tr("Settings")).text_base().font_weight(FontWeight::SEMIBOLD)))
        .children(SettingsSection::ALL.into_iter().map(|s| {
            let (label, glyph) = s.label_icon();
            let selected = s == current;
            let tint = if selected { c.fg } else { c.muted };
            div()
                .id(SharedString::from(format!("settings_nav_{label}")))
                .cursor_pointer()
                .flex()
                .items_center()
                .gap(px(10.0))
                .px(px(10.0))
                .py(px(8.0))
                .rounded(px(12.0))
                .when(selected, |d| d.bg(c.surface3))
                .hover(move |d| d.bg(c.surface2))
                .on_click(cx.listener(move |v, _, _, cx| v.on_select_settings_section(s, cx)))
                .child(icon(glyph, 18.0, tint))
                .child(div().text_sm().text_color(tint).child(tr(label)))
        }));

    div()
        .size_full()
        .flex()
        .bg(c.bg)
        .text_color(c.fg)
        .child(nav)
        .child(
            div()
                .flex_1()
                .min_w_0()
                .h_full()
                .flex()
                .flex_col()
                .child(page_header(tr(current.label_icon().0), None, state.dark_mode))
                .child(
                    div()
                        .id("settings_scroll")
                        .flex_1()
                        .min_h_0()
                        .overflow_y_scroll()
                        .px(px(24.0))
                        .pt(px(4.0))
                        .pb(px(28.0))
                        .child(div().max_w(px(760.0)).flex().flex_col().gap(px(24.0)).children(render_section(host, state, current, cx))),
                ),
        )
}
