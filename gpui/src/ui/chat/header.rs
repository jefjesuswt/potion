//! Chat header after Compose `ChatHeader`: "mascot Persona / title", state and icon buttons.
use crate::i18n::tr;
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::panel_state::RightPanelTab;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::icons::icon;
use crate::ui::mascot::{mascot_for};
use crate::ui::sidebar_state::{session_label, session_state_label};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, Stateful, Div,
    StatefulInteractiveElement, Styled,
};

pub trait ChatHeaderHost: Sized + 'static {
    fn panel_tab(&self) -> RightPanelTab;
    fn on_toggle_panel_tab(&mut self, tab: RightPanelTab, cx: &mut Context<Self>);
    fn on_stop_session(&mut self, session_id: String, cx: &mut Context<Self>);
}

/// Round 32px icon button used across headers.
pub fn icon_button(id: &'static str, glyph: &'static str, active: bool, c: PotionColors) -> Stateful<Div> {
    div()
        .id(id)
        .size(px(32.0))
        .flex_none()
        .rounded_full()
        .cursor_pointer()
        .flex()
        .items_center()
        .justify_center()
        .when(active, |s| s.bg(c.surface3))
        .hover(move |s| s.bg(c.surface2))
        .child(icon(glyph, 18.0, if active { c.fg } else { c.muted }))
}

pub fn render_chat_header<V: ChatHeaderHost>(
    host: &V,
    session: Option<&SessionSummary>,
    persona: Option<&PersonaSummary>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let name = persona.map_or(tr("Assistant"), |p| p.name.as_str()).to_string();
    let title = session.map_or_else(|| tr("New session").to_string(), |s| session_label(&s.title));
    let current = host.panel_tab();
    let panel_btn = |id: &'static str, glyph: &'static str, tab: RightPanelTab, cx: &mut Context<V>| {
        icon_button(id, glyph, current == tab, c).on_click(cx.listener(move |v, _, _, cx| v.on_toggle_panel_tab(tab, cx)))
    };

    div()
        .flex()
        .items_center()
        .gap(px(10.0))
        .px(px(24.0))
        .h(px(64.0))
        .flex_none()
        .border_b_1()
        .border_color(c.border)
        .child(mascot_for(persona, 28.0, dark, session.map(|s| s.state)))
        .child(div().text_base().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(name))
        .child(div().text_base().text_color(c.muted).child("/"))
        .child(div().flex_1().min_w_0().truncate().text_base().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(title))
        .children(session.map(|s| div().text_xs().text_color(c.muted).child(session_state_label(s.state))))
        .children(session.filter(|s| s.state.is_live()).map(|s| {
            let sid = s.id.clone();
            icon_button("stop_session", "stop", false, c).on_click(cx.listener(move |v, _, _, cx| v.on_stop_session(sid.clone(), cx)))
        }))
        .child(panel_btn("open_agent_btn", "panel", RightPanelTab::Agent, cx))
        .child(panel_btn("open_browser_btn", "monitor", RightPanelTab::Browser, cx))
        .child(panel_btn("open_term_btn", "terminal", RightPanelTab::Terminal, cx))
        .child(panel_btn("open_changes_btn", "diff", RightPanelTab::Changes, cx))
        .child(panel_btn("open_env_btn", "layers", RightPanelTab::Environment, cx))
}
