//! Settings pane after Compose `SettingsPane`: 232px nav column and the selected section on the right.
use crate::i18n::{tr, Lang};
use crate::client::ConnectionState;
use crate::protocol::persona::{ModelOption, PersonaSummary};
use crate::state::app_state::SettingsSection;
use crate::state::knowledge_state::KnowledgeState;
use crate::state::pairing_state::PairingState;
use crate::state::services_state::ServicesState;
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::kit::{list_row, page_header, page_scroll, Density};
use crate::ui::settings_knowledge::KnowledgeHost;
use crate::ui::settings_pairing::PairingHost;
use crate::ui::settings_services::LocalServicesHost;
use crate::ui::settings_sections::render_section;
use gpui_kit::{
    div, px, Context, IntoElement, ParentElement, SharedString, StatefulInteractiveElement, Styled,
    Window,
};

/// Theme, language and motion (Settings → General).
pub trait AppearanceHost: Sized + 'static {
    fn on_set_theme(&mut self, pref: crate::theme::pref::ThemePref, cx: &mut Context<Self>);
    fn on_set_language(&mut self, lang: Lang, window: &mut Window, cx: &mut Context<Self>);
    fn on_set_reduce_motion(&mut self, reduced: bool, cx: &mut Context<Self>) {
        let _ = (reduced, cx);
    }
}

/// The settings overlay itself; each section asks for its own host.
pub trait SettingsHost: AppearanceHost + KnowledgeHost + PairingHost + LocalServicesHost + crate::ui::settings_nodes::NodesHost {
    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>);
    fn on_close_settings(&mut self, cx: &mut Context<Self>);
    fn on_edit_persona_page(&mut self, persona_id: String, cx: &mut Context<Self>);
}

/// What the settings overlay shows: its own state (knowledge, pairing) and what it borrows from the app.
pub struct SettingsPage<'a> {
    pub knowledge: &'a KnowledgeState,
    pub pairing: &'a PairingState,
    pub services: &'a ServicesState,
    /// Machines paired with the hub, and the «Pair a machine» PIN.
    pub nodes: &'a [crate::protocol::nodes::NodeSummary],
    pub node_pair: &'a crate::state::nodes_state::NodePairState,
    pub connection: &'a ConnectionState,
    pub personas: &'a [PersonaSummary],
    pub models: &'a [ModelOption],
    pub dark_mode: bool,
    pub section: SettingsSection,
}

pub fn render_settings_nav<V: SettingsHost>(state: &SettingsPage, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let current = state.section;

    div()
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
        .children(SettingsSection::ALL.into_iter().map(|s| {
            let (label, glyph) = s.label_icon();
            let selected = s == current;
            let tint = if selected { c.fg } else { c.muted };
            list_row(SharedString::from(format!("settings_nav_{label}")), Density::Normal, selected, false, c)
                .on_click(cx.listener(move |v, _, _, cx| v.on_select_settings_section(s, cx)))
                .child(icon(glyph, 18.0, tint))
                .child(div().text_color(tint).child(tr(label)))
        }))
}

pub fn render_settings_content<V: SettingsHost>(host: &V, state: &SettingsPage, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let current = state.section;

    div()
        .flex_1()
        .min_w_0()
        .h_full()
        .bg(c.bg)
        .text_color(c.fg)
        .flex()
        .flex_col()
        .child(page_header(tr(current.label_icon().0), None, c))
        .child(
            // Full width: no max width, so there's no empty band beside the content.
            page_scroll("settings_scroll")
                .px(px(24.0))
                .pt(px(4.0))
                .pb(px(28.0))
                .gap(px(24.0))
                .children(render_section(host, state, current, cx)),
        )
}

pub fn render_settings_area<V: SettingsHost>(host: &V, state: &SettingsPage, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    div()
        .size_full()
        .flex()
        .bg(c.bg)
        .text_color(c.fg)
        .child(render_settings_nav(state, cx))
        .child(render_settings_content(host, state, cx))
}
