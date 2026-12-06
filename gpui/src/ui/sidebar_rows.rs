//! Sidebar rows, measured after Compose `SessionList.kt` (rows 8dp inset, radius 12, mascot 36/18).
use crate::i18n::tr;
use crate::protocol::debate::{Debate, DebateOutcomeStatus};
use crate::protocol::models::{SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::app_state::AppState;
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use crate::ui::kit::{icon_button, list_row, pill, row_text, section_label, Density, IconFill, PillSize, Tone};
use crate::ui::sessions::loose::runtime_badge;
use gpui_kit::base::{ObservedElement, TestSupportExt};
use gpui_kit::component::label::Label;
use crate::ui::mascot::{animated_persona_mascot, mascot_for, MascotState};
use crate::ui::sidebar_state::{debate_subtitle, role_label, session_label, session_state_label, PersonaGroup};
use gpui_kit::{
    div, px, AnyElement, ClickEvent, Div, ElementId, FontWeight, InteractiveElement, IntoElement,
    ParentElement, SharedString, Stateful, StatefulInteractiveElement, Styled, Window, App,
};

/// Row shell of the sidebar: a list row inset 8 px from the edges.
pub fn sidebar_row(id: impl Into<ElementId>, density: Density, selected: bool, c: PotionColors) -> ObservedElement<Stateful<Div>> {
    list_row(id, density, selected, false, c).mx(px(8.0))
}

/// Group title of the sidebar ("Debates · 2", "Team · 3").
pub fn group_label(text: String, c: PotionColors) -> Div {
    section_label(text, false, c).pl(px(16.0)).pt(px(12.0)).pb(px(4.0))
}

pub fn debate_row(
    ix: usize,
    d: &Debate,
    personas: &[PersonaSummary],
    age: String,
    selected: bool,
    dark: bool,
    c: PotionColors,
    on_click: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> impl IntoElement {
    let colors: Vec<Option<&PersonaSummary>> = d
        .persona_ids
        .iter()
        .take(2)
        .map(|id| personas.iter().find(|p| &p.id == id))
        .collect();
    let stack = div()
        .relative()
        .size(px(36.0))
        .flex_none()
        .children(colors.iter().enumerate().map(|(i, col)| {
            div().absolute().left(px(i as f32 * 12.0)).top(px(i as f32 * 10.0)).child(mascot_for(*col, 24.0, dark, None))
        }));
    let result_ready = d
        .outcome
        .as_ref()
        .is_some_and(|o| o.status == DebateOutcomeStatus::Proposed);
    let subtitle = div()
        .flex()
        .items_center()
        .gap(px(6.0))
        .child(div().flex_1().min_w_0().truncate().text_color(c.muted).child(debate_subtitle(d)))
        .children(result_ready.then(|| {
            pill(tr("Result ready"), Tone::Ok, PillSize::Small, c)
                .id(SharedString::from(format!("debate_result_ready_{}", d.id)))
                .test_support()
        }))
        .into_any_element();
    sidebar_row(("debate_row", ix), Density::Media, selected, c)
        .on_click(on_click)
        .child(stack)
        .child(row_text(
            div()
                .flex()
                .gap(px(8.0))
                .child(div().flex_1().min_w_0().truncate().text_color(c.fg).child(d.topic.clone()))
                .child(div().flex_none().text_color(c.muted).child(age)),
            Some(subtitle),
        ))
}

#[allow(clippy::too_many_arguments)]
pub fn persona_row(
    ix: usize,
    g: &PersonaGroup,
    model: String,
    headline: MascotState,
    open: bool,
    dark: bool,
    c: PotionColors,
    on_toggle: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
    on_edit: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> impl IntoElement {
    let p = g.persona;
    let latest = g.sessions.first();
    let subtitle = latest.map_or_else(|| tr("No sessions yet").to_string(), |s| session_label(&s.title));
    sidebar_row(("persona_row", ix), Density::Media, false, c)
        .pr(px(4.0))
        .on_click(on_toggle)
        .child(animated_persona_mascot(format!("sidebar_persona:{}", p.id), p, 36.0, dark, headline))
        .child(row_text(
            div()
                .flex()
                .items_baseline()
                .gap(px(6.0))
                .child(div().flex_none().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(p.name.clone()))
                .child(div().min_w_0().truncate().text_color(c.muted).child(format!("{} · {model}", role_label(&p.role)))),
            Some(div().truncate().text_color(c.muted).child(subtitle).into_any_element()),
        ))
        .child(icon_button(("persona_edit", ix), "edit", 28.0, IconFill::Ghost, false, c).on_click(move |e, w, cx| {
            cx.stop_propagation();
            on_edit(e, w, cx)
        }))
        .child(icon(if open { "chevron-down" } else { "chevron-right" }, 14.0, c.muted))
}

/// Row under an expanded persona: "Nueva sesión" or one of its sessions.
pub fn session_row(
    id: impl Into<ElementId>,
    leading: AnyElement,
    title: String,
    subtitle: Option<String>,
    selected: bool,
    warn: bool,
    c: PotionColors,
    on_click: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> impl IntoElement {
    sidebar_row(id, Density::Normal, selected, c)
        .pl(px(30.0))
        .on_click(on_click)
        .child(leading)
        .child(row_text(
            div().truncate().text_color(c.fg).child(title),
            subtitle.map(|s| div().truncate().child(Label::new(s).text_color(if warn { c.warn } else { c.muted })).into_any_element()),
        ))
}

/// Loose session row in the sidebar conversation list: runtime badge instead of a persona mascot.
pub fn loose_sidebar_session_row(
    s: &SessionSummary,
    subtitle: String,
    selected: bool,
    warn: bool,
    c: PotionColors,
    on_click: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> impl IntoElement {
    let badge: AnyElement = match s.loose_runtime() {
        Some(rt) => runtime_badge(rt, PillSize::Small, c).into_any_element(),
        None => pill(s.runtime.as_deref().unwrap_or(&s.persona_id).to_string(), Tone::Neutral, PillSize::Small, c)
            .into_any_element(),
    };
    sidebar_row(
        gpui_kit::ElementId::Name(format!("session_row_{}", s.id).into()),
        Density::Normal,
        selected,
        c,
    )
    .on_click(on_click)
    .child(row_text(
        div()
            .flex()
            .items_center()
            .gap(px(6.0))
            .child(div().flex_1().min_w_0().truncate().text_color(c.fg).child(session_label(&s.title)))
            .child(badge),
        Some(
            div()
                .truncate()
                .child(Label::new(subtitle).text_color(if warn { c.warn } else { c.muted }))
                .into_any_element(),
        ),
    ))
}

/// «Waiting for your answer (n)» / «Waiting for permission (n)» while the session needs you.
pub fn waiting_status(state: &AppState, s: &SessionSummary) -> Option<String> {
    let asking = state.questions.pending_for(&s.id);
    let waiting = state.permissions.iter().filter(|p| p.session_id == s.id).count() + asking;
    match (asking, waiting) {
        (1.., _) => Some(format!("{} ({waiting})", tr("Waiting for your answer"))),
        (0, 1..) => Some(format!("{} ({waiting})", tr("Waiting for permission"))),
        _ => None,
    }
}

pub fn session_subtitle(s: &SessionSummary) -> String {
    let base = if s.state == SessionState::Queued {
        format!("{} · {}", tr("Queued"), tr("Starts when a slot frees up"))
    } else {
        session_state_label(s.state).to_string()
    };
    if s.parent_session_id.is_some() { format!("{base} · {}", tr("started by the coordinator")) } else { base }
}
