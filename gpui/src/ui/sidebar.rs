//! Desktop sidebar after Compose: search pill + round "+", debates, coordinator / team with their
//! sessions, background tasks, and the icon nav footer.
use crate::i18n::tr;
use crate::client::ConnectionState;
use crate::protocol::terminal::TaskStatus;
use crate::state::app_state::{AppRoute, AppState};
use crate::theme::{theme_colors, PotionColors};
use crate::ui::chat::model_labels::model_label;
use crate::ui::icons::icon;
use crate::ui::mascot::{persona_mascot};
use crate::ui::menu::{menu_card, menu_option};
use crate::ui::sidebar_rows::{debate_row, persona_row, section_label, session_row, session_subtitle};
use crate::ui::sidebar_state::{ago, filter_debates, is_coordinator, persona_groups, session_label, SidebarUi};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    anchored, deferred, div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};

pub trait SidebarHost: Sized + 'static {
    fn sidebar_ui(&self) -> &SidebarUi;
    fn on_toggle_persona_expanded(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_toggle_plus_menu(&mut self, cx: &mut Context<Self>);
    fn on_nav_row_down(&mut self, at: gpui_kit::Point<gpui_kit::Pixels>, cx: &mut Context<Self>);
    fn on_close_nav_menu(&mut self, at: Option<gpui_kit::Point<gpui_kit::Pixels>>, cx: &mut Context<Self>);
    fn on_edit_persona_from_sidebar(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_new_persona_from_sidebar(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_board(&mut self, cx: &mut Context<Self>);
    fn on_open_personas(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_routines(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_memory(&mut self, window: &mut Window, cx: &mut Context<Self>);
    /// The Artifacts page: what agents published, in every project.
    fn on_open_artifacts(&mut self, cx: &mut Context<Self>);
    fn on_open_settings(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_permissions(&mut self, cx: &mut Context<Self>);
    fn on_open_settings_at(&mut self, section: crate::state::app_state::SettingsSection, window: &mut Window, cx: &mut Context<Self>);
    fn on_select_persona(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_select_session(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_new_debate(&mut self, cx: &mut Context<Self>);
    fn on_select_debate(&mut self, debate_id: String, cx: &mut Context<Self>);
    fn on_select_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>);
}

pub fn render_sidebar<V: SidebarHost>(host: &V, state: &AppState, status: String, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    div()
        .size_full()
        .flex()
        .flex_col()
        .bg(c.surface)
        .border_r_1()
        .border_color(c.border)
        .child(header(host, c, cx))
        .child(
            div()
                .id("sidebar_scroll")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .py(px(4.0))
                .flex()
                .flex_col()
                .gap(px(2.0))
                .children(tasks_section(state, c, cx))
                .children(list(host, state, c, cx)),
        )
        .child(crate::ui::sidebar_nav::nav_footer(state, host.sidebar_ui(), cx))
        .children(status_line(state, status, c))
}

fn header<V: SidebarHost>(host: &V, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let ui = host.sidebar_ui();
    let plus = div()
        .id("sidebar_plus")
        .size(px(38.0))
        .flex_none()
        .rounded_full()
        .bg(c.surface2)
        .cursor_pointer()
        .hover(move |s| s.bg(c.surface3))
        .flex()
        .items_center()
        .justify_center()
        .on_click(cx.listener(|v, _, _, cx| v.on_toggle_plus_menu(cx)))
        .child(icon("plus", 18.0, c.fg));

    div()
        .flex()
        .items_center()
        .gap(px(8.0))
        .p(px(12.0))
        .child(
            div()
                .flex_1()
                .h(px(38.0))
                .px(px(12.0))
                .rounded_full()
                .bg(c.surface2)
                .flex()
                .items_center()
                .gap(px(6.0))
                .child(icon("search", 16.0, c.muted))
                .child(div().flex_1().child(Input::new(&ui.search).appearance(false).cleanable(true))),
        )
        .child(div().relative().child(plus).when(ui.plus_open, |s| s.child(plus_menu(c, cx))))
}

fn plus_menu<V: SidebarHost>(c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    deferred(
        anchored().child(
            menu_card(c)
                .mt(px(44.0))
                .w(px(220.0))
                .child(menu_option("plus_new_persona", "user", tr("New persona"), false, c).on_click(cx.listener(|v, _, w, cx| v.on_new_persona_from_sidebar(w, cx))))
                .child(menu_option("new_debate", "chat", tr("New debate"), false, c).on_click(cx.listener(|v, _, _, cx| v.on_new_debate(cx)))),
        ),
    )
}

fn list<V: SidebarHost>(host: &V, state: &AppState, c: PotionColors, cx: &mut Context<V>) -> Vec<AnyElement> {
    let dark = state.dark_mode;
    let ui = host.sidebar_ui();
    let query = ui.search.read(cx).value().to_string();
    let (active_sid, draft_pid) = match &state.route {
        AppRoute::Chat { session_id, persona_id } => (session_id.clone(), persona_id.clone()),
        _ => (None, None),
    };
    let active_did = match &state.route {
        AppRoute::Debate { debate_id } => debate_id.clone(),
        _ => None,
    };
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
    let mut out: Vec<AnyElement> = Vec::new();

    let debates = filter_debates(&state.debates, &query);
    if !debates.is_empty() {
        out.push(section_label(format!("{} · {}", tr("Debates"), debates.len()), c).into_any_element());
        for (ix, d) in debates.into_iter().enumerate() {
            let did = d.id.clone();
            let selected = active_did.as_deref() == Some(d.id.as_str());
            let click = cx.listener(move |v, _, _, cx| v.on_select_debate(did.clone(), cx));
            out.push(debate_row(ix, d, &state.personas, ago(d.updated_at, now), selected, dark, c, click).into_any_element());
        }
    }

    let groups = persona_groups(&state.personas, &state.sessions, &state.debates, &query);
    if groups.is_empty() && out.is_empty() {
        out.push(div().p(px(16.0)).text_xs().text_color(c.muted).child(tr("No results.")).into_any_element());
    }
    let team = groups.iter().filter(|g| !is_coordinator(g.persona)).count();
    for (ix, g) in groups.iter().enumerate() {
        let coordinator = is_coordinator(g.persona);
        if ix == 0 && coordinator {
            out.push(section_label(tr("Coordinator").into(), c).into_any_element());
        }
        if !coordinator && (ix == 0 || is_coordinator(groups[ix - 1].persona)) {
            out.push(section_label(format!("{} · {team}", tr("Team")), c).into_any_element());
        }
        let pid = g.persona.id.clone();
        let open = ui.expanded.contains(&pid) || !query.trim().is_empty();
        let (toggle_id, edit_id) = (pid.clone(), pid.clone());
        out.push(
            persona_row(
                ix,
                g,
                model_label(&g.persona.model, &state.models),
                open,
                dark,
                c,
                cx.listener(move |v, _, _, cx| v.on_toggle_persona_expanded(toggle_id.clone(), cx)),
                cx.listener(move |v, _, w, cx| v.on_edit_persona_from_sidebar(edit_id.clone(), w, cx)),
            )
            .into_any_element(),
        );
        if !open {
            continue;
        }
        let new_pid = pid.clone();
        out.push(
            session_row(
                ("new_session_row", ix),
                icon("plus", 18.0, c.muted).into_any_element(),
                tr("New session").into(),
                None,
                active_sid.is_none() && draft_pid.as_deref() == Some(pid.as_str()),
                false,
                c,
                cx.listener(move |v, _, _, cx| v.on_select_persona(new_pid.clone(), cx)),
            )
            .into_any_element(),
        );
        for s in &g.sessions {
            let sid = s.id.clone();
            let asking = state.questions.pending_for(&s.id);
            let waiting = state.permissions.iter().filter(|p| p.session_id == s.id).count() + asking;
            let subtitle = if asking > 0 {
                format!("{} ({waiting})", tr("Waiting for your answer"))
            } else if waiting > 0 {
                format!("{} ({waiting})", tr("Waiting for permission"))
            } else {
                session_subtitle(s)
            };
            out.push(
                session_row(
                    gpui_kit::ElementId::Name(format!("session_row_{}", s.id).into()),
                    persona_mascot(g.persona, 18.0, dark, Some(s.state)).into_any_element(),
                    session_label(&s.title),
                    Some(subtitle),
                    active_sid.as_deref() == Some(s.id.as_str()),
                    waiting > 0,
                    c,
                    cx.listener(move |v, _, w, cx| v.on_select_session(sid.clone(), w, cx)),
                )
                .into_any_element(),
            );
        }
    }
    out
}

/// Only when something is off (Compose shows nothing while connected).
fn status_line(state: &AppState, status: String, c: PotionColors) -> Option<impl IntoElement> {
    let dot = match state.connection {
        ConnectionState::Connected { .. } => return None,
        ConnectionState::Connecting { .. } => c.warn,
        ConnectionState::NotPaired => c.muted,
        _ => c.err,
    };
    let quota = state.quota.as_ref().map(|q| {
        let pct = |w: &Option<crate::protocol::models::QuotaWindow>, label: &str| {
            w.as_ref().map(|w| format!("{label} {}%", (w.utilization * 100.0).round() as i64))
        };
        [pct(&q.five_hour, "5h"), pct(&q.seven_day, "7d")].into_iter().flatten().collect::<Vec<_>>().join(" · ")
    });
    Some(div()
        .px(px(18.0))
        .pb(px(10.0))
        .flex()
        .items_center()
        .gap(px(6.0))
        .text_xs()
        .text_color(c.muted)
        .child(div().size(px(6.0)).rounded_full().bg(dot))
        .child(div().flex_1().min_w_0().child(Label::new(status).id("connection_status").text_xs().text_color(c.muted)))
        .children(quota.filter(|q| !q.is_empty())))
}

fn tasks_section<V: SidebarHost>(state: &AppState, c: PotionColors, cx: &mut Context<V>) -> Option<impl IntoElement> {
    if state.panel.tasks.is_empty() {
        return None;
    }
    let running = state.panel.running_tasks_count();
    Some(
        div()
            .id("background_tasks")
            .flex()
            .flex_col()
            .gap(px(2.0))
            .child(section_label(format!("{} · {running} {}", tr("Background tasks"), tr("running")), c))
            .children(state.panel.tasks.iter().enumerate().map(|(ix, t)| {
                let (sid, tid) = (t.session_id.clone(), t.task_id.clone());
                let st_lbl = match t.status {
                    TaskStatus::Running => tr("running"),
                    TaskStatus::Completed => tr("completed"),
                    TaskStatus::Failed => tr("failed"),
                    TaskStatus::Stopped => tr("stopped"),
                };
                crate::ui::sidebar_rows::row_base(("task_row", ix), false, c)
                    .gap(px(8.0))
                    .px(px(10.0))
                    .py(px(7.0))
                    .on_click(cx.listener(move |v, _, _, cx| v.on_select_task(sid.clone(), tid.clone(), cx)))
                    .child(icon("terminal", 16.0, c.muted))
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .child(div().truncate().text_sm().text_color(c.fg).child(t.description.clone()))
                            .child(div().text_xs().text_color(c.muted).child(st_lbl)),
                    )
            })),
    )
}
