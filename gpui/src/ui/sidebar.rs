use crate::client::ConnectionState;
use crate::protocol::debate::DebateStatus;
use crate::protocol::models::SessionState;
use crate::protocol::terminal::TaskStatus;
use crate::state::app_state::{AppRoute, AppState};
use crate::theme::theme_colors;
use crate::ui::mascot::mascot_avatar;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};

pub trait SidebarHost: Sized + 'static {
    fn on_toggle_theme(&mut self, cx: &mut Context<Self>);
    fn on_open_board(&mut self, cx: &mut Context<Self>);
    fn on_open_personas(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_routines(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_memory(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_settings(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_select_persona(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_select_session(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_new_debate(&mut self, cx: &mut Context<Self>);
    fn on_select_debate(&mut self, debate_id: String, cx: &mut Context<Self>);
    fn on_select_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>);
}

pub fn render_sidebar<V: SidebarHost>(
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let dark = state.dark_mode;
    let (conn_label, conn_color) = connection_badge(&state.connection, c);

    let active_sid = match &state.route {
        AppRoute::Chat { session_id, .. } => session_id.as_deref(),
        _ => None,
    };
    let active_did = match &state.route {
        AppRoute::Debate { debate_id } => debate_id.as_deref(),
        _ => None,
    };

    div()
        .size_full()
        .flex()
        .flex_col()
        .bg(c.surface)
        .border_r_1()
        .border_color(c.border)
        .child(header_row(conn_label, conn_color, dark, c, cx))
        .children(quota_bar(state, c))
        .child(crate::ui::sidebar_nav::nav_row(state, cx))
        .child(
            div()
                .id("sidebar_scroll")
                .flex_1()
                .overflow_y_scroll()
                .p(px(10.0))
                .flex()
                .flex_col()
                .gap(px(14.0))
                .child(personas_section(state, dark, c, cx))
                .child(sessions_section(state, active_sid, dark, c, cx))
                .child(debates_section(state, active_did, c, cx))
                .children(tasks_section(state, c, cx)),
        )
}

fn connection_badge(conn: &ConnectionState, c: crate::theme::PotionColors) -> (String, gpui_kit::Hsla) {
    match conn {
        ConnectionState::Connected { hub_version } => (format!("Hub v{hub_version}"), c.ok),
        ConnectionState::Connecting { attempt } => (format!("Conectando ({attempt})"), c.warn),
        ConnectionState::Disconnected { .. } => ("Desconectado".to_string(), c.err),
        ConnectionState::Unauthorized => ("No autorizado".to_string(), c.err),
        ConnectionState::NotPaired => ("Sin emparejar".to_string(), c.muted),
    }
}

fn header_row<V: SidebarHost>(
    conn_label: String,
    conn_color: gpui_kit::Hsla,
    dark: bool,
    c: crate::theme::PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    div()
        .flex()
        .items_center()
        .justify_between()
        .px(px(12.0))
        .py(px(10.0))
        .border_b_1()
        .border_color(c.border)
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(2.0))
                .child(div().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child("Potion"))
                .child(div().text_xs().text_color(conn_color).child(conn_label)),
        )
        .child(
            Button::new("toggle_theme")
                .ghost()
                .label(if dark { "Claro" } else { "Oscuro" })
                .on_click(cx.listener(|view, _, _, cx| view.on_toggle_theme(cx))),
        )
}

fn quota_bar(state: &AppState, c: crate::theme::PotionColors) -> Option<impl IntoElement> {
    let q = state.quota.as_ref()?;
    let p5 = q.five_hour.as_ref().map(|w| format!("5h {}%", (w.utilization * 100.0).round() as i64));
    let p7 = q.seven_day.as_ref().map(|w| format!("7d {}%", (w.utilization * 100.0).round() as i64));
    let summary = [p5, p7].into_iter().flatten().collect::<Vec<_>>().join(" · ");
    Some(
        div()
            .px(px(12.0))
            .py(px(6.0))
            .border_b_1()
            .border_color(c.border)
            .text_xs()
            .text_color(c.muted)
            .child(if summary.is_empty() { format!("Cuota: {}", q.status) } else { format!("Cuota {summary}") }),
    )
}

fn personas_section<V: SidebarHost>(
    state: &AppState,
    dark: bool,
    c: crate::theme::PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child("PERSONAS"))
        .child(
            div()
                .flex()
                .flex_wrap()
                .gap(px(6.0))
                .children(state.personas.iter().enumerate().map(|(ix, p)| {
                    let pid = p.id.clone();
                    div()
                        .id(("persona_chip", ix))
                        .cursor_pointer()
                        .flex()
                        .items_center()
                        .gap(px(6.0))
                        .px(px(8.0))
                        .py(px(4.0))
                        .rounded(px(999.0))
                        .bg(c.surface2)
                        .border_1()
                        .border_color(c.border)
                        .on_click(cx.listener(move |view, _, _, cx| view.on_select_persona(pid.clone(), cx)))
                        .child(mascot_avatar(p.color.as_deref(), 18.0, dark, None))
                        .child(div().text_xs().text_color(c.fg).child(p.name.clone()))
                })),
        )
}

fn sessions_section<V: SidebarHost>(
    state: &AppState,
    active_sid: Option<&str>,
    dark: bool,
    c: crate::theme::PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap(px(4.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child("SESIONES"))
        .children(state.sessions.iter().enumerate().map(|(ix, s)| {
            let sid = s.id.clone();
            let selected = active_sid == Some(s.id.as_str());
            let color = state.personas.iter().find(|p| p.id == s.persona_id).and_then(|p| p.color.as_deref());
            let state_tag = match s.state {
                SessionState::Running => Some("Ejecutando"),
                SessionState::WaitingPermission => Some("Permiso"),
                SessionState::Error => Some("Error"),
                SessionState::Queued => Some("En cola"),
                _ => None,
            };
            div()
                .id(("session_row", ix))
                .cursor_pointer()
                .flex()
                .items_center()
                .gap(px(8.0))
                .px(px(8.0))
                .py(px(6.0))
                .rounded(px(8.0))
                .bg(if selected { c.surface3 } else { c.surface })
                .on_click(cx.listener(move |view, _, window, cx| view.on_select_session(sid.clone(), window, cx)))
                .child(mascot_avatar(color, 24.0, dark, Some(s.state)))
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .flex()
                        .flex_col()
                        .gap(px(1.0))
                        .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.fg).truncate().child(s.title.clone()))
                        .children(state_tag.map(|tag| div().text_xs().text_color(c.warn).child(tag)))
                        .children(s.preview.as_ref().map(|pv| div().text_xs().text_color(c.muted).truncate().child(pv.clone()))),
                )
        }))
}

fn debates_section<V: SidebarHost>(
    state: &AppState,
    active_did: Option<&str>,
    c: crate::theme::PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap(px(4.0))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child("DEBATES"))
                .child(
                    Button::new("new_debate")
                        .ghost()
                        .label("+ Nuevo")
                        .on_click(cx.listener(|view, _, _, cx| view.on_new_debate(cx))),
                ),
        )
        .children(state.debates.iter().enumerate().map(|(ix, d)| {
            let did = d.id.clone();
            let selected = active_did == Some(d.id.as_str());
            let badge = if d.status == DebateStatus::Running { "En curso" } else { "Cerrado" };
            div()
                .id(("debate_row", ix))
                .cursor_pointer()
                .px(px(8.0))
                .py(px(6.0))
                .rounded(px(8.0))
                .bg(if selected { c.surface3 } else { c.surface })
                .on_click(cx.listener(move |view, _, _, cx| view.on_select_debate(did.clone(), cx)))
                .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.fg).truncate().child(d.topic.clone()))
                .child(div().text_xs().text_color(c.muted).child(format!("{badge} · ronda {}", d.round)))
        }))
}

fn tasks_section<V: SidebarHost>(
    state: &AppState,
    c: crate::theme::PotionColors,
    cx: &mut Context<V>,
) -> Option<impl IntoElement> {
    if state.panel.tasks.is_empty() {
        return None;
    }
    let running = state.panel.running_tasks_count();
    Some(
        div()
            .id("background_tasks")
            .flex()
            .flex_col()
            .gap(px(4.0))
            .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(Label::new(format!("Background tasks · {running} running"))))
            .children(state.panel.tasks.iter().enumerate().map(|(ix, t)| {
                let (sid, tid) = (t.session_id.clone(), t.task_id.clone());
                let st_lbl = match t.status {
                    TaskStatus::Running => "running",
                    TaskStatus::Completed => "completed",
                    TaskStatus::Failed => "failed",
                    TaskStatus::Stopped => "stopped",
                };
                div()
                    .id(("task_row", ix))
                    .cursor_pointer()
                    .px(px(8.0))
                    .py(px(6.0))
                    .rounded(px(8.0))
                    .bg(c.surface2)
                    .on_click(cx.listener(move |v, _, _, cx| v.on_select_task(sid.clone(), tid.clone(), cx)))
                    .child(div().text_xs().text_color(c.fg).truncate().child(t.description.clone()))
                    .child(div().text_xs().text_color(c.muted).child(st_lbl))
            })),
    )
}
