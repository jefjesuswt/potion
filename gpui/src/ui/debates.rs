use crate::i18n::tr;
use crate::protocol::debate::{Debate, DebateStatus, DEBATE_HUMAN_ID};
use crate::protocol::persona::PersonaSummary;
use crate::theme::theme_colors;
use crate::ui::mascot::mascot_avatar;
use gpui_kit::base::Disableable;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::text::TextView;
use gpui_kit::{
    div, px, App, AppContext, Context, Entity, FontWeight, InteractiveElement, IntoElement,
    ParentElement, StatefulInteractiveElement, Styled, Window,
};
use std::collections::HashSet;

pub struct DebateDraftState {
    pub topic_input: Entity<InputState>,
    pub steer_input: Entity<InputState>,
    pub selected_personas: HashSet<String>,
    pub max_turns: u32,
}

impl DebateDraftState {
    pub fn new(window: &mut Window, cx: &mut App) -> Self {
        let topic_input = cx.new(|cx| InputState::new(window, cx).placeholder(tr("Debate topic…")));
        let steer_input = cx.new(|cx| InputState::new(window, cx).placeholder(tr("Write to reopen and steer the debate…")));
        Self {
            topic_input,
            steer_input,
            selected_personas: HashSet::new(),
            max_turns: 8,
        }
    }
}

pub trait DebateHost: Sized + 'static {
    fn debate_draft(&self) -> &DebateDraftState;
    fn debate_draft_mut(&mut self) -> &mut DebateDraftState;
    fn on_start_debate(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_close_debate(&mut self, debate_id: String, cx: &mut Context<Self>);
    fn on_steer_debate(&mut self, debate_id: String, window: &mut Window, cx: &mut Context<Self>);
}

pub fn render_debate_area<V: DebateHost>(
    host: &V,
    debate: Option<&Debate>,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    match debate {
        None => render_new_debate(host, personas, dark, cx).into_any_element(),
        Some(d) => render_debate_room(host, d, personas, dark, cx).into_any_element(),
    }
}

fn render_new_debate<V: DebateHost>(
    host: &V,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let draft = host.debate_draft();
    let can_start = draft.selected_personas.len() >= 2;

    div()
        .flex_1()
        .h_full()
        .p(px(24.0))
        .flex()
        .flex_col()
        .gap(px(16.0))
        .child(div().text_lg().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(tr("New debate")))
        .child(Input::new(&draft.topic_input))
        .child(div().text_xs().text_color(c.muted).child(tr("Pick at least 2 participants:")))
        .child(
            div()
                .flex()
                .flex_wrap()
                .gap(px(8.0))
                .children(personas.iter().enumerate().map(|(ix, p)| {
                    let pid = p.id.clone();
                    let active = draft.selected_personas.contains(&p.id);
                    div()
                        .id(("debate_pick", ix))
                        .cursor_pointer()
                        .flex()
                        .items_center()
                        .gap(px(6.0))
                        .px(px(10.0))
                        .py(px(6.0))
                        .rounded(px(999.0))
                        .bg(if active { c.info_bg } else { c.surface2 })
                        .border_1()
                        .border_color(if active { c.info } else { c.border })
                        .on_click(cx.listener(move |v, _, _, cx| {
                            let set = &mut v.debate_draft_mut().selected_personas;
                            if !set.remove(&pid) {
                                set.insert(pid.clone());
                            }
                            cx.notify();
                        }))
                        .child(mascot_avatar(p.color.as_deref(), 18.0, dark, None))
                        .child(div().text_xs().text_color(c.fg).child(p.name.clone()))
                })),
        )
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(10.0))
                .child(div().text_xs().text_color(c.muted).child(format!("{}: {}", tr("Max turns"), draft.max_turns)))
                .child(Button::new("turns_minus").ghost().label("-2").on_click(cx.listener(|v, _, _, cx| {
                    let d = v.debate_draft_mut();
                    d.max_turns = d.max_turns.saturating_sub(2).max(2);
                    cx.notify();
                })))
                .child(Button::new("turns_plus").ghost().label("+2").on_click(cx.listener(|v, _, _, cx| {
                    let d = v.debate_draft_mut();
                    d.max_turns = (d.max_turns + 2).min(100);
                    cx.notify();
                }))),
        )
        .child(
            Button::new("start_debate_btn")
                .primary()
                .disabled(!can_start)
                .label(tr("Start debate"))
                .on_click(cx.listener(|v, _, window, cx| v.on_start_debate(window, cx))),
        )
}

fn render_debate_room<V: DebateHost>(
    host: &V,
    d: &Debate,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let draft = host.debate_draft();
    let running = d.status == DebateStatus::Running;
    let did_close = d.id.clone();
    let did_steer = d.id.clone();

    div()
        .flex_1()
        .h_full()
        .flex()
        .flex_col()
        .child(
            div()
                .px(px(16.0))
                .py(px(10.0))
                .border_b_1()
                .border_color(c.border)
                .bg(c.surface)
                .flex()
                .items_center()
                .justify_between()
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .child(div().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(d.topic.clone()))
                        .child(div().text_xs().text_color(c.muted).child(format!(
                            "Ronda {} · {} · {}",
                            d.round,
                            if running { tr("Running") } else { tr("Closed") },
                            d.speaking.as_deref().map(|s| format!("hablando: {s}")).unwrap_or_default()
                        ))),
                )
                .children(running.then(|| {
                    Button::new("close_debate_btn")
                        .danger()
                        .label(tr("Close debate"))
                        .on_click(cx.listener(move |v, _, _, cx| v.on_close_debate(did_close.clone(), cx)))
                })),
        )
        .child(
            div()
                .id("debate_turns_scroll")
                .flex_1()
                .overflow_y_scroll()
                .p(px(16.0))
                .flex()
                .flex_col()
                .gap(px(10.0))
                .children(d.turns.iter().enumerate().map(|(ix, t)| {
                    let is_human = t.persona_id == DEBATE_HUMAN_ID;
                    let p = personas.iter().find(|p| p.id == t.persona_id);
                    let name = if is_human { tr("You").to_string() } else { p.map(|x| x.name.clone()).unwrap_or_else(|| t.persona_id.clone()) };
                    let color = p.and_then(|x| x.color.as_deref());
                    div()
                        .p(px(12.0))
                        .rounded(px(14.0))
                        .bg(if is_human { c.bubble_me } else { c.surface })
                        .border_1()
                        .border_color(c.border)
                        .flex()
                        .flex_col()
                        .gap(px(6.0))
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .gap(px(8.0))
                                .children((!is_human).then(|| mascot_avatar(color, 20.0, dark, None)))
                                .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(if is_human { c.on_bubble_me } else { c.fg }).child(format!("{name} · ronda {}", t.round))),
                        )
                        .child(if t.passed {
                            div().text_xs().text_color(c.muted).child(tr("Passed.")).into_any_element()
                        } else if is_human {
                            div().text_sm().text_color(c.on_bubble_me).child(t.text.clone()).into_any_element()
                        } else {
                            TextView::markdown(format!("deb_{}_{ix}", d.id), t.text.clone()).into_any_element()
                        })
                })),
        )
        .children(running.then(|| {
            div()
                .p(px(12.0))
                .border_t_1()
                .border_color(c.border)
                .bg(c.surface)
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(div().flex_1().child(Input::new(&draft.steer_input)))
                .child(
                    Button::new("steer_debate_btn")
                        .primary()
                        .label("Enviar")
                        .on_click(cx.listener(move |v, _, window, cx| v.on_steer_debate(did_steer.clone(), window, cx))),
                )
        }))
}
