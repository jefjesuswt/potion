//! A debate after Compose `DebateScreen`: header with its state, the topic, the participants' stage,
//! the turns round by round (who passed, your steers) and a composer that steers or reopens it.
use crate::i18n::{fill, tr};
use crate::protocol::debate::{Debate, DebateStatus, DebateTurn, DEBATE_HUMAN_ID};
use crate::protocol::persona::PersonaSummary;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::board::tile::pill;
use crate::ui::debates::DebateHost;
use crate::ui::icons::round_icon_button;
use crate::ui::markdown::markdown;
use crate::ui::mascot::{mascot_look, MascotLook, MascotState};
use crate::ui::sidebar_state::debate_end_label;
use gpui_kit::base::Disableable;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, StatefulInteractiveElement, Styled};

const COLUMN: f32 = 760.0;

fn persona<'a>(personas: &'a [PersonaSummary], id: &str) -> Option<&'a PersonaSummary> {
    personas.iter().find(|p| p.id == id)
}

/// Turns said by personas (your steers don't count against the limit).
pub fn persona_turn_count(d: &Debate) -> usize {
    d.turns.iter().filter(|t| t.persona_id != DEBATE_HUMAN_ID).count()
}

fn stage(d: &Debate, personas: &[PersonaSummary], dark: bool, c: PotionColors) -> impl IntoElement {
    let running = d.status == DebateStatus::Running;
    div().w_full().p(px(16.0)).rounded(px(20.0)).bg(c.surface).flex().flex_wrap().justify_center().items_end().gap(px(20.0)).children(d.persona_ids.iter().map(|id| {
        let p = persona(personas, id);
        let active = running && d.speaking.as_deref() == Some(id.as_str());
        div()
            .flex()
            .flex_col()
            .items_center()
            .gap(px(6.0))
            .child(mascot_look(&MascotLook::of(p), 56.0, dark, if active { MascotState::Running } else { MascotState::Idle }))
            .child(Label::new(p.map_or(id.clone(), |p| p.name.clone())).text_xs().text_color(if active { c.info } else { c.muted }).when(active, |l| l.font_weight(FontWeight::SEMIBOLD)))
    }))
}

fn turn_row(d: &Debate, ix: usize, t: &DebateTurn, personas: &[PersonaSummary], dark: bool, c: PotionColors) -> AnyElement {
    if t.persona_id == DEBATE_HUMAN_ID {
        return div()
            .w_full()
            .flex()
            .flex_col()
            .items_end()
            .gap(px(4.0))
            .child(div().pr(px(6.0)).child(Label::new(tr("You · steer")).text_xs().text_color(c.muted)))
            .child(div().max_w(px(560.0)).px(px(14.0)).py(px(10.0)).rounded(px(20.0)).bg(c.bubble_me).text_color(c.on_bubble_me).text_sm().child(t.text.clone()))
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
                .child(Label::new(p.map_or(t.persona_id.clone(), |p| p.name.clone())).text_sm().font_weight(FontWeight::MEDIUM).text_color(c.muted))
                .child(if t.passed {
                    div().flex().child(pill(tr("Passed"), c.fg, c.surface3)).into_any_element()
                } else {
                    div().w_full().px(px(14.0)).py(px(10.0)).rounded(px(20.0)).bg(c.surface).child(markdown(format!("deb_{}_{ix}", d.id), t.text.clone())).into_any_element()
                }),
        )
        .into_any_element()
}

pub fn render_debate_room<V: DebateHost>(host: &V, d: &Debate, personas: &[PersonaSummary], dark: bool, connected: bool, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(dark);
    let running = d.status == DebateStatus::Running;
    let (did_close, did_steer) = (d.id.clone(), d.id.clone());

    let header = div()
        .px(px(24.0))
        .pt(px(16.0))
        .pb(px(8.0))
        .min_h(px(68.0))
        .flex()
        .items_center()
        .gap(px(8.0))
        .child(div().flex_1().text_2xl().font_weight(FontWeight::BOLD).child(tr("Debate")))
        .child(if running {
            pill(fill(tr("Round {}"), &[&(d.round + 1).to_string()]), c.info, c.info_bg)
        } else {
            pill(tr("Closed"), c.fg, c.surface3)
        })
        .children(running.then(|| {
            Button::new("close_debate_btn")
                .ghost()
                .rounded(px(999.0))
                .label(tr("Close"))
                .disabled(!connected)
                .on_click(cx.listener(move |v, _, _, cx| v.on_close_debate(did_close.clone(), cx)))
        }));

    let mut feed: Vec<AnyElement> = Vec::new();
    for (ix, t) in d.turns.iter().enumerate() {
        if ix == 0 || d.turns[ix - 1].round != t.round {
            feed.push(div().pt(px(8.0)).child(Label::new(fill(tr("Round {}"), &[&(t.round + 1).to_string()])).text_xs().font_weight(FontWeight::MEDIUM).text_color(c.muted)).into_any_element());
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
                .child(mascot_look(&MascotLook::of(Some(p)), 32.0, dark, MascotState::Running))
                .child(Label::new(fill(tr("{} is thinking…"), &[&p.name])).text_sm().text_color(c.muted))
                .into_any_element(),
        ),
        (false, _) => d.ended_by.map(|end| div().flex().child(pill(debate_end_label(end), c.ok, c.ok_bg)).into_any_element()),
        _ => None,
    };

    let column = div()
        .w_full()
        .max_w(px(COLUMN))
        .px(px(16.0))
        .pb(px(16.0))
        .flex()
        .flex_col()
        .gap(px(12.0))
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(6.0))
                .child(div().text_base().font_weight(FontWeight::SEMIBOLD).child(d.topic.clone()))
                .child(Label::new(format!("{} {} · {}/{} {}", d.persona_ids.len(), tr("personas"), persona_turn_count(d), d.max_turns, tr("turns"))).text_xs().text_color(c.muted)),
        )
        .child(stage(d, personas, dark, c))
        .children(feed)
        .children(status);

    let composer = div().w_full().max_w(px(COLUMN)).p(px(10.0)).rounded(px(20.0)).bg(c.surface2).border_1().border_color(c.border).flex().items_end().gap(px(8.0))
        .child(div().flex_1().child(Input::new(&host.debate_draft().steer_input).appearance(false)))
        .child(
            round_icon_button("steer_debate_btn", "send", c.primary, c.on_primary)
                .when(!connected, |d| d.opacity(0.5))
                .on_click(cx.listener(move |v, _, window, cx| v.on_steer_debate(did_steer.clone(), window, cx))),
        );

    div()
        .flex_1()
        .h_full()
        .flex()
        .flex_col()
        .bg(c.bg)
        .text_color(c.fg)
        .child(header)
        .child(div().id("debate_turns_scroll").flex_1().min_h_0().overflow_y_scroll().flex().flex_col().items_center().child(column))
        .child(div().w_full().px(px(16.0)).py(px(12.0)).flex().justify_center().child(composer))
}
