//! A debate after Compose `DebateScreen`: header with its state, the goal banner, the participants' stage,
//! the turns round by round (who passed, your steers), the outcome card, and a composer that steers or reopens it.
use crate::i18n::{fill, tr};
use crate::protocol::debate::{Debate, DebateStatus, DebateTurn, StoredDebateGoal, DEBATE_HUMAN_ID};
use crate::protocol::persona::PersonaSummary;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::debates::{stored_goal_label, DebateHost};
use crate::ui::kit::{
    agent_bubble, card, composer_shell, icon_button, page_column, page_header, page_scroll, pill,
    pill_button, section_label, user_bubble, IconFill, PillSize, PillVariant, Tone, FORM_WIDTH,
};
use crate::ui::markdown::markdown;
use crate::ui::mascot::{animated_mascot_for, mascot_look, MascotLook, MascotState};
use crate::ui::sidebar_state::debate_end_label;
use gpui_kit::base::{Disableable, TestSupportExt};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

fn persona<'a>(personas: &'a [PersonaSummary], id: &str) -> Option<&'a PersonaSummary> {
    personas.iter().find(|p| p.id == id)
}

/// Turns said by personas (your steers don't count against the limit).
pub fn persona_turn_count(d: &Debate) -> usize {
    d.turns.iter().filter(|t| t.persona_id != DEBATE_HUMAN_ID).count()
}

fn goal_banner(goal: &StoredDebateGoal, c: PotionColors) -> impl IntoElement {
    let tone = if goal.is_free() { Tone::Neutral } else { Tone::Info };
    let options = goal.options();
    card(c.surface, 16.0, 14.0, true, c)
        .id("debate_goal_banner")
        .w_full()
        .gap(px(8.0))
        .child(div().flex().child(pill(stored_goal_label(goal), tone, PillSize::Small, c)))
        .children(goal.question().map(|q| {
            Label::new(q.to_string()).font_weight(FontWeight::MEDIUM).text_color(c.fg).whitespace_normal()
        }))
        .when(!options.is_empty(), |box_| {
            box_.child(
                div().flex().flex_col().gap(px(4.0)).children(options.iter().enumerate().map(
                    |(ix, opt)| {
                        div()
                            .flex()
                            .gap(px(6.0))
                            .child(Label::new(format!("{}.", ix + 1)).text_color(c.muted))
                            .child(Label::new(opt.clone()).text_color(c.fg).whitespace_normal())
                    },
                )),
            )
        })
        .test_support()
}

fn stage(d: &Debate, personas: &[PersonaSummary], dark: bool, c: PotionColors) -> impl IntoElement {
    let running = d.status == DebateStatus::Running;
    card(c.surface, 20.0, 16.0, false, c)
        .w_full()
        .flex_row()
        .flex_wrap()
        .justify_center()
        .items_end()
        .gap(px(20.0))
        .children(d.persona_ids.iter().map(|id| {
            let p = persona(personas, id);
            let active = running && d.speaking.as_deref() == Some(id.as_str());
            div()
                .flex()
                .flex_col()
                .items_center()
                .gap(px(6.0))
                .child(animated_mascot_for(
                    format!("debate_stage:{}:{id}", d.id),
                    p,
                    56.0,
                    dark,
                    if active { MascotState::Thinking } else { MascotState::Idle },
                ))
                .child(
                    Label::new(p.map_or(id.clone(), |p| p.name.clone()))
                        .text_color(if active { c.info } else { c.muted })
                        .when(active, |l| l.font_weight(FontWeight::MEDIUM)),
                )
        }))
}

fn turn_row(
    d: &Debate,
    ix: usize,
    t: &DebateTurn,
    personas: &[PersonaSummary],
    dark: bool,
    c: PotionColors,
) -> AnyElement {
    if t.persona_id == DEBATE_HUMAN_ID {
        return div()
            .w_full()
            .flex()
            .flex_col()
            .items_end()
            .gap(px(4.0))
            .child(div().pr(px(6.0)).child(Label::new(tr("You · steer")).text_color(c.muted)))
            .child(user_bubble(t.text.clone(), 560.0, c))
            .into_any_element();
    }
    let p = persona(personas, &t.persona_id);
    let state = if t.passed { MascotState::Stopped } else { MascotState::Idle };
    div()
        .w_full()
        .flex()
        .gap(px(10.0))
        .child(mascot_look(&MascotLook::of(p), 32.0, dark, state))
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(
                    Label::new(p.map_or(t.persona_id.clone(), |p| p.name.clone()))
                        .font_weight(FontWeight::MEDIUM)
                        .text_color(c.muted),
                )
                .child(if t.passed {
                    div()
                        .flex()
                        .child(pill(tr("Passed"), Tone::Neutral, PillSize::Small, c))
                        .into_any_element()
                } else {
                    agent_bubble(markdown(format!("deb_{}_{ix}", d.id), t.text.clone()), true, c)
                        .into_any_element()
                }),
        )
        .into_any_element()
}

pub fn render_debate_room<V: DebateHost>(
    host: &V,
    d: &Debate,
    personas: &[PersonaSummary],
    dark: bool,
    connected: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let running = d.status == DebateStatus::Running;
    let has_goal = !d.goal.is_free();
    let (did_close, did_close_plain, did_steer) = (d.id.clone(), d.id.clone(), d.id.clone());

    let header = page_header(tr("Debate"), None, c)
        .child(if running {
            pill(fill(tr("Round {}"), &[&(d.round + 1).to_string()]), Tone::Info, PillSize::Small, c)
        } else {
            pill(tr("Closed"), Tone::Neutral, PillSize::Small, c)
        })
        .children((running && has_goal).then(|| {
            pill_button("close_without_outcome_btn", tr("Close without result"), PillVariant::Ghost)
                .disabled(!connected)
                .on_click(
                    cx.listener(move |v, _, _, cx| v.on_close_debate(did_close_plain.clone(), false, cx)),
                )
        }))
        .children(running.then(|| {
            pill_button("close_debate_btn", tr("Close"), PillVariant::Ghost)
                .disabled(!connected)
                .on_click(cx.listener(move |v, _, _, cx| {
                    v.on_close_debate(did_close.clone(), has_goal, cx)
                }))
        }));

    let mut feed: Vec<AnyElement> = Vec::new();
    for (ix, t) in d.turns.iter().enumerate() {
        if ix == 0 || d.turns[ix - 1].round != t.round {
            feed.push(
                section_label(fill(tr("Round {}"), &[&(t.round + 1).to_string()]), false, c)
                    .pt(px(8.0))
                    .into_any_element(),
            );
        }
        feed.push(turn_row(d, ix, t, personas, dark, c));
    }
    let speaking = d.speaking.as_deref().and_then(|id| persona(personas, id));
    let status: Option<AnyElement> = match (running, speaking) {
        (true, Some(p)) => Some(
            div()
                .flex()
                .items_center()
                .gap(px(10.0))
                .child(animated_mascot_for(
                    format!("debate_thinking:{}", d.id),
                    Some(p),
                    32.0,
                    dark,
                    MascotState::Thinking,
                ))
                .child(Label::new(fill(tr("{} is thinking…"), &[&p.name])).text_color(c.muted))
                .into_any_element(),
        ),
        (false, _) => d.ended_by.map(|end| {
            div()
                .flex()
                .child(pill(debate_end_label(end), Tone::Ok, PillSize::Small, c))
                .into_any_element()
        }),
        _ => None,
    };

    let outcome_card = has_goal
        .then(|| d.outcome.as_ref())
        .flatten()
        .map(|o| crate::ui::debate_outcome::render_debate_outcome(host, d, o, personas, dark, connected, cx));

    let column = page_column(FORM_WIDTH)
        .px(px(16.0))
        .pb(px(16.0))
        .gap(px(12.0))
        .child(goal_banner(&d.goal, c))
        .children(outcome_card)
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(6.0))
                .child(div().font_weight(FontWeight::MEDIUM).child(d.topic.clone()))
                .child(
                    Label::new(format!(
                        "{} {} · {}/{} {}",
                        d.persona_ids.len(),
                        tr("personas"),
                        persona_turn_count(d),
                        d.max_turns,
                        tr("turns")
                    ))
                    .text_color(c.muted),
                ),
        )
        .child(stage(d, personas, dark, c))
        .children(feed)
        .children(status);

    let composer = composer_shell(FORM_WIDTH, c)
        .p(px(10.0))
        .flex()
        .items_end()
        .gap(px(8.0))
        .child(div().flex_1().child(Input::new(&host.debate_draft().steer_input).appearance(false)))
        .child(
            icon_button("steer_debate_btn", "send", 32.0, IconFill::Primary, false, c)
                .when(!connected, |d| d.opacity(0.5))
                .on_click(
                    cx.listener(move |v, _, window, cx| v.on_steer_debate(did_steer.clone(), window, cx)),
                ),
        );

    div()
        .flex_1()
        .h_full()
        .flex()
        .flex_col()
        .bg(c.bg)
        .text_color(c.fg)
        .child(header)
        .child(page_scroll("debate_turns_scroll").items_center().child(column))
        .child(div().w_full().px(px(16.0)).py(px(12.0)).flex().justify_center().child(composer))
}
