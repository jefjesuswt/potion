//! Chat header after Compose `ChatHeader`: "mascot Persona / title", state and icon buttons.
use crate::i18n::tr;
use crate::protocol::models::{SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::panel_state::RightPanelTab;
use crate::theme::theme_colors;
use crate::ui::kit::{icon_button, pill, text_tooltip, IconFill, PillSize, Tone};
use crate::ui::mascot::{animated_mascot_for, MascotState};
use crate::ui::sessions::loose::runtime_badge;
use crate::ui::sidebar_state::{session_label, session_state_label};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub trait ChatHeaderHost: Sized + 'static {
    fn panel_tab(&self) -> RightPanelTab;
    fn on_toggle_panel_tab(&mut self, tab: RightPanelTab, cx: &mut Context<Self>);
    fn on_stop_session(&mut self, session_id: String, cx: &mut Context<Self>);
    /// Machines paired with the hub, to show where a session runs (empty = only the hub's machine).
    fn nodes(&self) -> &[crate::protocol::nodes::NodeSummary] {
        &[]
    }
}

pub fn render_chat_header<V: ChatHeaderHost>(
    host: &V,
    session: Option<&SessionSummary>,
    persona: Option<&PersonaSummary>,
    mascot_state: MascotState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let current = host.panel_tab();
    let panel_btn = |id: &'static str, glyph: &'static str, tab: RightPanelTab, cx: &mut Context<V>| {
        icon_button(id, glyph, 32.0, IconFill::Ghost, current == tab, c).on_click(cx.listener(move |v, _, _, cx| v.on_toggle_panel_tab(tab, cx)))
    };

    let mut bar = div()
        .flex()
        .items_center()
        .gap(px(10.0))
        .px(px(24.0))
        .h(px(64.0))
        .flex_none()
        .border_b_1()
        .border_color(c.border);

    if let Some(s) = session.filter(|s| s.is_loose()) {
        let title = session_label(&s.title);
        let title_el = if s.title.starts_with("Copy of ") {
            div()
                .id("loose_forked_from")
                .flex_1()
                .min_w_0()
                .truncate()
                .child(Label::new(title).font_weight(FontWeight::MEDIUM).text_color(c.fg))
                .test_support()
                .into_any_element()
        } else {
            div()
                .flex_1()
                .min_w_0()
                .truncate()
                .child(Label::new(title).font_weight(FontWeight::MEDIUM).text_color(c.fg))
                .into_any_element()
        };
        if let Some(rt) = s.loose_runtime() {
            bar = bar.child(runtime_badge(rt, PillSize::Small, c));
        }
        bar = bar.children(crate::ui::sessions::loose::machine_badge(s.node_id.as_deref(), host.nodes(), c));
        bar = bar.child(div().text_color(c.muted).child("/")).child(title_el);
    } else if session.is_some() || persona.is_some() {
        let name = persona.map_or(tr("Assistant"), |p| p.name.as_str()).to_string();
        let title = session.map_or_else(|| tr("New session").to_string(), |s| session_label(&s.title));
        let key = format!("chat_header:{}", session.map_or("draft", |s| s.id.as_str()));
        bar = bar
            .child(animated_mascot_for(key, persona, 28.0, dark, mascot_state))
            .child(div().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(name))
            .child(div().text_color(c.muted).child("/"))
            .child(div().flex_1().min_w_0().truncate().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(title));
    } else {
        bar = bar.child(div().flex_1());
    }

    bar.children(session.map(|s| match s.state {
        SessionState::Queued => div()
            .id("chat_header_queued")
            .flex()
            .items_center()
            .gap(px(8.0))
            .child(pill(tr("Queued"), Tone::Warn, PillSize::Small, c))
            .child(Label::new(tr("Starts when a slot frees up")).text_color(c.muted))
            .test_support()
            .into_any_element(),
        SessionState::WaitingPermission => {
            div().text_color(c.warn).child(session_state_label(s.state)).into_any_element()
        }
        SessionState::Error => {
            div().text_color(c.err).child(session_state_label(s.state)).into_any_element()
        }
        _ => div().text_color(c.muted).child(session_state_label(s.state)).into_any_element(),
    }))
        .children(session.filter(|s| s.state.is_live()).map(|s| {
            let sid = s.id.clone();
            div()
                .id("stop_session_tip_anchor")
                .tooltip(text_tooltip("stop_session_tip", tr("Stop session"), c))
                .child(icon_button("stop_session", "stop", 32.0, IconFill::Ghost, false, c).on_click(cx.listener(move |v, _, _, cx| v.on_stop_session(sid.clone(), cx))))
        }))
        .child(panel_btn("open_agent_btn", "panel", RightPanelTab::Agent, cx))
        .child(panel_btn("open_browser_btn", "monitor", RightPanelTab::Browser, cx))
        .child(panel_btn("open_term_btn", "terminal", RightPanelTab::Terminal, cx))
        .child(panel_btn("open_changes_btn", "diff", RightPanelTab::Changes, cx))
        .child(panel_btn("open_env_btn", "layers", RightPanelTab::Environment, cx))
}
