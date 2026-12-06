//! Agent tasks in the sidebar (docs/features/chats-de-agentes.md): the `agent_tasks` row on top of
//! your list and the `agent_tasks_list` that replaces it, with persona chips. A task opens its chat.
use crate::i18n::{fill, tr, tr_in};
use crate::protocol::models::{SessionState, SessionSummary};
use crate::state::agent_tasks::{involves, origin_label, running_count, task_personas};
use crate::state::app_state::{AppRoute, AppState};
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use crate::ui::kit::{row_text, segment, Density, SegmentLook};
use crate::ui::mascot::{animated_persona_mascot, mascot_for, MascotState};
use crate::ui::sidebar::SidebarHost;
use crate::ui::sidebar_rows::{session_row, sidebar_row, waiting_status};
use crate::ui::sidebar_state::{session_label, session_state_label};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, StatefulInteractiveElement, Styled};

/// «Agent tasks» with «{n} running»; clicking opens or closes the list. `None` without tasks.
pub fn agent_tasks_row<V: SidebarHost>(tasks: &[&SessionSummary], open: bool, c: PotionColors, cx: &mut Context<V>) -> Option<AnyElement> {
    if tasks.is_empty() {
        return None;
    }
    let running = fill(tr_in("tasks", "{} running"), &[&running_count(tasks).to_string()]);
    let row = sidebar_row("agent_tasks", Density::Normal, open, c)
        .on_click(cx.listener(|v, _, _, cx| {
            let ui = v.sidebar_ui_mut();
            ui.tasks_open = !ui.tasks_open;
            cx.notify();
        }))
        // Como en Android (`AgentTasksRow`, `PotionIcons.Layers`): docs/features/componentes.md.
        .child(icon("layers", 18.0, c.muted))
        .child(row_text(Label::new(tr("Agent tasks")).text_color(c.fg), Some(Label::new(running).text_color(c.muted).into_any_element())))
        .child(icon(if open { "chevron-down" } else { "chevron-right" }, 14.0, c.muted));
    Some(row.into_any_element())
}

/// Persona chips (`agent_tasks_persona`) over one row per task, in the order of `tasks`.
pub fn agent_tasks_list<V: SidebarHost>(
    host: &V,
    state: &AppState,
    tasks: &[&SessionSummary],
    active_sid: Option<&str>,
    now: i64,
    c: PotionColors,
    cx: &mut Context<V>,
) -> AnyElement {
    let (all, personas, dark) = (&state.sessions[..], &state.personas[..], state.dark_mode);
    let chosen = host.sidebar_ui().tasks_persona.clone();
    let chips = task_personas(tasks, all, personas).into_iter().enumerate().map(|(ix, p)| {
        let (pid, selected) = (p.id.clone(), chosen.as_deref() == Some(p.id.as_str()));
        segment(("agent_tasks_persona", ix), p.name.clone(), selected, SegmentLook::Toggle, Some(mascot_for(Some(p), 16.0, dark, None).into_any_element()))
            .on_click(cx.listener(move |v, _, _, cx| {
                let ui = v.sidebar_ui_mut();
                ui.tasks_persona = (!selected).then(|| pid.clone());
                cx.notify();
            }))
    });
    let shown = tasks.iter().filter(|s| chosen.as_deref().is_none_or(|pid| involves(s, pid, all, personas)));
    let rows = shown.map(|s| {
        let persona = personas.iter().find(|p| p.id == s.persona_id);
        let leading = match persona {
            Some(p) => animated_persona_mascot(format!("agent_task:{}", s.id), p, 18.0, dark, MascotState::from_activity(state.session_activity(s, now))).into_any_element(),
            None => mascot_for(None, 18.0, dark, Some(s.state)).into_any_element(),
        };
        let title = format!("{} · {}", persona.map_or(s.persona_id.as_str(), |p| p.name.as_str()), session_label(&s.title));
        let waiting = waiting_status(state, s);
        let warn = waiting.is_some() || s.state == SessionState::Queued;
        let status = waiting.unwrap_or_else(|| session_state_label(s.state).into());
        let subtitle = origin_label(s, all, personas).map_or_else(|| status.clone(), |o| format!("{status} · {o}"));
        let sid = s.id.clone();
        session_row(
            gpui_kit::ElementId::Name(format!("session_row_{}", s.id).into()),
            leading,
            title,
            Some(subtitle),
            active_sid == Some(s.id.as_str()),
            warn,
            c,
            cx.listener(move |v, _, _, cx| v.on_navigate(AppRoute::Chat { session_id: Some(sid.clone()), persona_id: None }, cx)),
        )
    });
    div()
        .id("agent_tasks_list")
        .flex()
        .flex_col()
        .gap(px(2.0))
        .child(div().flex().flex_wrap().gap(px(6.0)).px(px(16.0)).py(px(6.0)).children(chips))
        .children(rows)
        .test_support()
        .into_any_element()
}
