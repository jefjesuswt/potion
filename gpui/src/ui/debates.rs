use crate::i18n::tr;
use crate::protocol::debate::Debate;
use crate::protocol::persona::PersonaSummary;
use crate::theme::theme_colors;
use crate::ui::mascot::persona_mascot;
use gpui_kit::base::Disableable;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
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
    connected: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    match debate {
        None => render_new_debate(host, personas, dark, cx).into_any_element(),
        Some(d) => crate::ui::debate_room::render_debate_room(host, d, personas, dark, connected, cx).into_any_element(),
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
                        .child(persona_mascot(p, 18.0, dark, None))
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
