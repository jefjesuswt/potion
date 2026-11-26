//! Sidebar rows, measured after Compose `SessionList.kt` (rows 8dp inset, radius 12, mascot 36/18).
use crate::i18n::tr;
use crate::protocol::debate::Debate;
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use crate::ui::mascot::mascot_avatar;
use crate::ui::sidebar_state::{debate_subtitle, role_label, session_label, session_state_label, PersonaGroup};
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AnyElement, ClickEvent, Div, ElementId, FontWeight, InteractiveElement, IntoElement,
    ParentElement, Stateful, StatefulInteractiveElement, Styled, Window, App,
};

/// Clickable row shell shared by every sidebar row.
pub fn row_base(id: impl Into<ElementId>, selected: bool, c: PotionColors) -> Stateful<Div> {
    div()
        .id(id)
        .mx(px(8.0))
        .rounded(px(12.0))
        .cursor_pointer()
        .flex()
        .items_center()
        .when(selected, |s| s.bg(c.surface3))
        .hover(move |s| s.bg(c.surface2))
}

pub fn section_label(text: String, c: PotionColors) -> impl IntoElement {
    div().pl(px(16.0)).pt(px(12.0)).pb(px(4.0)).child(Label::new(text).text_xs().font_weight(FontWeight::MEDIUM).text_color(c.muted))
}

fn two_lines(title: impl IntoElement, subtitle: Option<AnyElement>) -> Div {
    div().flex_1().min_w_0().flex().flex_col().child(title).children(subtitle)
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
    let colors: Vec<Option<&str>> = d
        .persona_ids
        .iter()
        .take(2)
        .map(|id| personas.iter().find(|p| &p.id == id).and_then(|p| p.color.as_deref()))
        .collect();
    let stack = div()
        .relative()
        .size(px(36.0))
        .flex_none()
        .children(colors.iter().enumerate().map(|(i, col)| {
            div().absolute().left(px(i as f32 * 12.0)).top(px(i as f32 * 10.0)).child(mascot_avatar(*col, 24.0, dark, None))
        }));
    row_base(("debate_row", ix), selected, c)
        .gap(px(10.0))
        .pl(px(8.0))
        .pr(px(10.0))
        .py(px(8.0))
        .on_click(on_click)
        .child(stack)
        .child(two_lines(
            div()
                .flex()
                .gap(px(8.0))
                .child(div().flex_1().min_w_0().truncate().text_sm().text_color(c.fg).child(d.topic.clone()))
                .child(div().flex_none().text_xs().text_color(c.muted).child(age)),
            Some(div().truncate().text_xs().text_color(c.muted).child(debate_subtitle(d)).into_any_element()),
        ))
}

#[allow(clippy::too_many_arguments)]
pub fn persona_row(
    ix: usize,
    g: &PersonaGroup,
    model: String,
    open: bool,
    dark: bool,
    c: PotionColors,
    on_toggle: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
    on_edit: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> impl IntoElement {
    let p = g.persona;
    let latest = g.sessions.first();
    let subtitle = latest.map_or_else(|| tr("No sessions yet").to_string(), |s| session_label(&s.title));
    let headline = g.sessions.iter().map(|s| s.state).find(|s| s.is_busy());
    row_base(("persona_row", ix), false, c)
        .gap(px(10.0))
        .pl(px(8.0))
        .pr(px(4.0))
        .py(px(8.0))
        .on_click(on_toggle)
        .child(mascot_avatar(p.color.as_deref(), 36.0, dark, headline))
        .child(two_lines(
            div()
                .flex()
                .items_baseline()
                .gap(px(6.0))
                .child(div().flex_none().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(p.name.clone()))
                .child(div().min_w_0().truncate().text_xs().text_color(c.muted).child(format!("{} · {model}", role_label(&p.role)))),
            Some(div().truncate().text_xs().text_color(c.muted).child(subtitle).into_any_element()),
        ))
        .child(
            div()
                .id(("persona_edit", ix))
                .size(px(28.0))
                .flex_none()
                .rounded_full()
                .flex()
                .items_center()
                .justify_center()
                .hover(move |s| s.bg(c.surface3))
                .on_click(move |e, w, cx| {
                    cx.stop_propagation();
                    on_edit(e, w, cx)
                })
                .child(icon("edit", 14.0, c.muted)),
        )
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
    row_base(id, selected, c)
        .gap(px(8.0))
        .pl(px(30.0))
        .pr(px(10.0))
        .py(px(7.0))
        .on_click(on_click)
        .child(leading)
        .child(two_lines(
            div().truncate().text_sm().text_color(c.fg).child(title),
            subtitle.map(|s| div().truncate().text_xs().text_color(if warn { c.warn } else { c.muted }).child(s).into_any_element()),
        ))
}

pub fn session_subtitle(s: &SessionSummary) -> String {
    let base = session_state_label(s.state);
    if s.parent_session_id.is_some() { format!("{base} · {}", tr("started by the coordinator")) } else { base.to_string() }
}
