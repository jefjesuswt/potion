//! Desktop sidebar after Compose: search pill + round "+", debates, coordinator / team with their
//! sessions, background tasks, and the icon nav footer.
use crate::i18n::tr;
use crate::protocol::terminal::TaskStatus;
use crate::state::app_state::{AppRoute, AppState};
use crate::theme::{theme_colors, PotionColors};
use crate::state::environment_pref;
use crate::state::environments::{session_env, EnvChoice, EnvOptions};
use crate::ui::chat::model_labels::model_label;
use crate::ui::env_selector::{env_empty_text, env_selector, EnvSelectorHost};
use crate::ui::icons::icon;
use crate::ui::kit::{icon_button, pill_input, popover_card, row_text, Density, IconFill};
use crate::ui::mascot::{animated_persona_mascot, MascotState};
use crate::ui::menu::menu_option;
use crate::state::agent_tasks::{agent_tasks, is_yours};
use crate::ui::sidebar_rows::{
    debate_row, group_label, loose_sidebar_session_row, persona_row, session_row, session_subtitle,
    sidebar_row, waiting_status,
};
use crate::ui::sidebar_tasks::{agent_tasks_list, agent_tasks_row};
use crate::ui::sidebar_state::{
    ago, filter_debates, is_coordinator, loose_sessions, persona_groups, session_label, SidebarUi,
};
use gpui_kit::base::{TestSupportExt, TestTextExt};
use gpui_kit::component::input::Input;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    anchored, deferred, div, px, Anchor, AnyElement, Context, InteractiveElement, IntoElement,
    MouseButton, MouseDownEvent, ParentElement, StatefulInteractiveElement, Styled, Window,
};

pub trait SidebarHost: EnvSelectorHost {
    fn sidebar_ui(&self) -> &SidebarUi;
    fn sidebar_ui_mut(&mut self) -> &mut SidebarUi;
    /// Options of the environment selector (the shell adds the board's cards).
    fn env_options(&self, state: &AppState, cx: &gpui_kit::App) -> EnvOptions {
        let _ = cx;
        EnvOptions::build(&state.sessions, &[], &environment_pref::current())
    }
    /// Board cards waiting for the user to confirm them (badge on «Board»).
    fn cards_to_confirm(&self, cx: &gpui_kit::App) -> usize {
        let _ = cx;
        0
    }
    fn on_toggle_persona_expanded(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_plus_btn_down(&mut self, at: gpui_kit::Point<gpui_kit::Pixels>, window: &mut Window, cx: &mut Context<Self>);
    fn on_close_plus_menu(&mut self, at: Option<gpui_kit::Point<gpui_kit::Pixels>>, cx: &mut Context<Self>);
    fn on_nav_row_down(&mut self, at: gpui_kit::Point<gpui_kit::Pixels>, window: &mut Window, cx: &mut Context<Self>);
    fn on_close_nav_menu(&mut self, at: Option<gpui_kit::Point<gpui_kit::Pixels>>, cx: &mut Context<Self>);
    fn on_edit_persona_from_sidebar(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_new_persona_from_sidebar(&mut self, window: &mut Window, cx: &mut Context<Self>);
    /// Go to a screen: everything a route prepares or loads lives behind this one call.
    fn on_navigate(&mut self, route: AppRoute, cx: &mut Context<Self>);
    fn on_open_settings(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_settings_at(&mut self, section: crate::state::app_state::SettingsSection, window: &mut Window, cx: &mut Context<Self>);
    fn on_select_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>);
}

pub fn render_sidebar<V: SidebarHost>(host: &V, state: &AppState, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let env_opts = host.env_options(state, cx);
    div()
        .size_full()
        .flex()
        .flex_col()
        .bg(c.surface)
        .border_r_1()
        .border_color(c.border)
        .child(div().id("sidebar_env").px(px(8.0)).pt(px(8.0)).child(env_selector(&host.sidebar_ui().env, &env_opts, c, cx)))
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
                .children(list(host, state, &env_opts, c, cx)),
        )
        .child(crate::ui::sidebar_nav::nav_footer(state, host.sidebar_ui(), host.cards_to_confirm(cx), cx))
}

fn header<V: SidebarHost>(host: &V, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let ui = host.sidebar_ui();
    let plus = icon_button("sidebar_plus", "plus", 38.0, IconFill::Surface, false, c)
        .on_mouse_down(MouseButton::Left, cx.listener(|v, e: &MouseDownEvent, w, cx| v.on_plus_btn_down(e.position, w, cx)));

    div()
        .flex()
        .items_center()
        .gap(px(8.0))
        .p(px(12.0))
        .child(pill_input(Input::new(&ui.search).cleanable(true), 38.0, Some("search"), c).flex_1())
        .child(div().relative().child(plus).when(ui.plus.open, |s| s.child(plus_menu(ui, c, cx))))
}

fn plus_menu<V: SidebarHost>(ui: &SidebarUi, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    // 38 px trigger + 4 px gap = 42 px; TopRight aligns the menu's right edge with the "+" button.
    div().absolute().top(px(42.0)).right_0().child(deferred(
        anchored().anchor(Anchor::TopRight).child(
            popover_card(&ui.plus.focus, c, |v: &mut V, at, cx| v.on_close_plus_menu(at, cx), cx)
                .id("sidebar_plus_menu")
                .w(px(220.0))
                .child(menu_option("loose_new", "chat", tr("New session"), false, c).on_click(cx.listener(|v, _, _, cx| v.on_navigate(AppRoute::NewLooseSession { runtime: None }, cx))).test_support())
                .child(menu_option("plus_new_persona", "user", tr("New persona"), false, c).on_click(cx.listener(|v, _, w, cx| v.on_new_persona_from_sidebar(w, cx))))
                .child(menu_option("new_debate", "chat", tr("New debate"), false, c).on_click(cx.listener(|v, _, _, cx| v.on_navigate(AppRoute::Debate { debate_id: None }, cx))).test_support())
                .test_support(),
        ),
    ))
}

fn list<V: SidebarHost>(host: &V, state: &AppState, env_opts: &EnvOptions, c: PotionColors, cx: &mut Context<V>) -> Vec<AnyElement> {
    let dark = state.dark_mode;
    let ui = host.sidebar_ui();
    let query = ui.search.read(cx).value().to_string();
    let (active_sid, draft_pid) = match state.nav.route() {
        AppRoute::Chat { session_id, persona_id } => (session_id.clone(), persona_id.clone()),
        _ => (None, None),
    };
    let active_did = match state.nav.route() {
        AppRoute::Debate { debate_id } => debate_id.clone(),
        _ => None,
    };
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
    let mut out: Vec<AnyElement> = Vec::new();
    let env = environment_pref::current();
    let sessions: Vec<_> = state.sessions.iter().filter(|s| env.keeps(session_env(s))).cloned().collect();
    if env != EnvChoice::All && sessions.is_empty() {
        let text = env_empty_text(&env, env_opts);
        out.push(div().id("env_empty").p(px(16.0)).text_color(c.muted).child(text.clone()).test_support().test_text(text).into_any_element());
    }
    let tasks = agent_tasks(&sessions, |s| waiting_status(state, s).is_some());
    let tasks_open = ui.tasks_open && !tasks.is_empty();
    let tasks_row = agent_tasks_row(&tasks, tasks_open, c, cx);
    if tasks_open {
        out.extend(tasks_row);
        out.push(agent_tasks_list(host, state, &tasks, active_sid.as_deref(), now, c, cx));
        return out;
    }
    let sessions: Vec<_> = sessions.into_iter().filter(is_yours).collect();

    let debates = filter_debates(&state.debates, &query);
    if !debates.is_empty() {
        out.push(group_label(format!("{} · {}", tr("Debates"), debates.len()), c).into_any_element());
        for (ix, d) in debates.into_iter().enumerate() {
            let did = d.id.clone();
            let selected = active_did.as_deref() == Some(d.id.as_str());
            let click = cx.listener(move |v, _, _, cx| v.on_navigate(AppRoute::Debate { debate_id: Some(did.clone()) }, cx));
            out.push(debate_row(ix, d, &state.personas, ago(d.updated_at, now), selected, dark, c, click).into_any_element());
        }
    }

    let loose = loose_sessions(&state.personas, &sessions, &state.debates, &query);
    if !loose.is_empty() {
        out.push(group_label(format!("{} · {}", tr("Sessions"), loose.len()), c).into_any_element());
        for s in loose {
            let sid = s.id.clone();
            let status = waiting_status(state, s);
            let warn = status.is_some() || s.state == crate::protocol::models::SessionState::Queued;
            let subtitle = status.unwrap_or_else(|| session_subtitle(s));
            out.push(
                loose_sidebar_session_row(
                    s,
                    subtitle,
                    active_sid.as_deref() == Some(s.id.as_str()),
                    warn,
                    c,
                    cx.listener(move |v, _, _, cx| v.on_navigate(AppRoute::Chat { session_id: Some(sid.clone()), persona_id: None }, cx)),
                )
                .into_any_element(),
            );
        }
    }

    let groups = persona_groups(&state.personas, &sessions, &state.debates, &query);
    if groups.is_empty() && out.is_empty() {
        out.push(div().p(px(16.0)).text_color(c.muted).child(tr("No results.")).into_any_element());
    }
    let team = groups.iter().filter(|g| !is_coordinator(g.persona)).count();
    for (ix, g) in groups.iter().enumerate() {
        let coordinator = is_coordinator(g.persona);
        if ix == 0 && coordinator {
            out.push(group_label(tr("Coordinator").into(), c).into_any_element());
        }
        if !coordinator && (ix == 0 || is_coordinator(groups[ix - 1].persona)) {
            out.push(group_label(format!("{} · {team}", tr("Team")), c).into_any_element());
        }
        let pid = g.persona.id.clone();
        let open = ui.expanded.contains(&pid) || !query.trim().is_empty();
        let (toggle_id, edit_id) = (pid.clone(), pid.clone());
        let headline = g
            .sessions
            .iter()
            .map(|s| state.session_activity(s, now))
            .max_by_key(|a| a.headline_priority())
            .filter(|a| a.headline_priority() > 0)
            .map_or(MascotState::Idle, MascotState::from_activity);
        out.push(
            persona_row(
                ix,
                g,
                model_label(&g.persona.model, &state.models),
                headline,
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
                cx.listener(move |v, _, _, cx| v.on_navigate(AppRoute::Chat { session_id: None, persona_id: Some(new_pid.clone()) }, cx)),
            )
            .into_any_element(),
        );
        for s in &g.sessions {
            let sid = s.id.clone();
            let status = waiting_status(state, s);
            let warn = status.is_some() || s.state == crate::protocol::models::SessionState::Queued;
            let subtitle = status.unwrap_or_else(|| session_subtitle(s));
            let mstate = MascotState::from_activity(state.session_activity(s, now));
            out.push(
                session_row(
                    gpui_kit::ElementId::Name(format!("session_row_{}", s.id).into()),
                    animated_persona_mascot(format!("sidebar_session:{}", s.id), g.persona, 18.0, dark, mstate).into_any_element(),
                    session_label(&s.title),
                    Some(subtitle),
                    active_sid.as_deref() == Some(s.id.as_str()),
                    warn,
                    c,
                    cx.listener(move |v, _, _, cx| v.on_navigate(AppRoute::Chat { session_id: Some(sid.clone()), persona_id: None }, cx)),
                )
                .into_any_element(),
            );
        }
    }
    out.splice(0..0, tasks_row);
    out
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
            .child(group_label(format!("{} · {running} {}", tr("Background tasks"), tr("running")), c))
            .children(state.panel.tasks.iter().enumerate().map(|(ix, t)| {
                let (sid, tid) = (t.session_id.clone(), t.task_id.clone());
                let st_lbl = match t.status {
                    TaskStatus::Running => tr("running"),
                    TaskStatus::Completed => tr("completed"),
                    TaskStatus::Failed => tr("failed"),
                    TaskStatus::Stopped => tr("stopped"),
                };
                sidebar_row(("task_row", ix), Density::Normal, false, c)
                    .on_click(cx.listener(move |v, _, _, cx| v.on_select_task(sid.clone(), tid.clone(), cx)))
                    .child(icon("terminal", 16.0, c.muted))
                    .child(row_text(
                        div().truncate().text_color(c.fg).child(t.description.clone()),
                        Some(div().text_color(c.muted).child(st_lbl).into_any_element()),
                    ))
            })),
    )
}
