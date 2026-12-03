//! Read-only views for each debate outcome draft kind (`docs/features/debates.md`, states 4, 6, 7).
use crate::i18n::tr;
use crate::protocol::debate::{
    CardsDraft, ChooseDraft, DebateOutcomeDraft, DecisionDraft, RiskSeverity, RisksDraft,
    StoredDebateGoal,
};
use crate::theme::PotionColors;
use crate::ui::debate_outcome_edit::severity_label;
use crate::ui::kit::{card, pill, section_label, PillSize, Tone};
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, FontWeight, Hsla, IntoElement, ParentElement, Styled};

pub fn render_draft(
    goal: &StoredDebateGoal,
    draft: &DebateOutcomeDraft,
    muted: bool,
    c: PotionColors,
) -> AnyElement {
    let fg = if muted { c.muted } else { c.fg };
    match draft {
        DebateOutcomeDraft::Choose(d) => render_choose(goal, d, fg, muted, c).into_any_element(),
        DebateOutcomeDraft::Decision(d) => render_decision(d, fg, muted, c).into_any_element(),
        DebateOutcomeDraft::Cards(d) => render_cards(d, fg, muted, c).into_any_element(),
        DebateOutcomeDraft::Risks(d) => render_risks(d, fg, muted, c).into_any_element(),
    }
}

fn line(text: impl Into<String>, color: Hsla, struck: bool, medium: bool) -> impl IntoElement {
    Label::new(text.into())
        .text_color(color)
        .whitespace_normal()
        .when(medium, |el| el.font_weight(FontWeight::MEDIUM))
        .when(struck, |el| el.line_through())
}

fn render_choose(
    goal: &StoredDebateGoal,
    d: &ChooseDraft,
    fg: Hsla,
    muted: bool,
    c: PotionColors,
) -> impl IntoElement {
    let winner_label = goal
        .options()
        .get(d.winner)
        .cloned()
        .unwrap_or_else(|| format!("#{}", d.winner + 1));
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(pill(tr("Winner"), if muted { Tone::Neutral } else { Tone::Ok }, PillSize::Small, c))
                .child(line(winner_label, fg, muted, true)),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(section_label(tr("Reasons"), false, c))
                .children(d.reasons.iter().map(|r| line(format!("• {r}"), fg, muted, false))),
        )
        .when(!d.rejected.is_empty(), |box_| {
            box_.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(4.0))
                    .child(section_label(tr("Rejected"), false, c))
                    .children(
                        d.rejected
                            .iter()
                            .map(|r| line(format!("• {}: {}", r.option, r.why), c.muted, muted, false)),
                    ),
            )
        })
}

fn render_decision(d: &DecisionDraft, fg: Hsla, muted: bool, c: PotionColors) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(line(d.title.clone(), fg, muted, true))
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(section_label(tr("Context"), false, c))
                .child(line(d.context.clone(), fg, muted, false)),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(section_label(tr("Decision"), false, c))
                .child(line(d.decision.clone(), fg, muted, false)),
        )
        .when(!d.consequences.is_empty(), |box_| {
            box_.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(4.0))
                    .child(section_label(tr("Consequences"), false, c))
                    .children(d.consequences.iter().map(|item| line(format!("• {item}"), fg, muted, false))),
            )
        })
}

fn render_cards(d: &CardsDraft, fg: Hsla, muted: bool, c: PotionColors) -> impl IntoElement {
    div().flex().flex_col().gap(px(8.0)).children(d.cards.iter().map(|item| {
        card(c.surface2, 12.0, 10.0, true, c)
            .gap(px(4.0))
            .child(line(item.title.clone(), fg, muted, true))
            .child(line(item.body.clone(), c.muted, muted, false))
    }))
}

fn render_risks(d: &RisksDraft, fg: Hsla, muted: bool, c: PotionColors) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .children(d.items.iter().map(|item| {
            let tone = if muted {
                Tone::Neutral
            } else {
                match item.severity {
                    RiskSeverity::High => Tone::Err,
                    RiskSeverity::Medium => Tone::Warn,
                    RiskSeverity::Low => Tone::Info,
                }
            };
            card(c.surface2, 12.0, 10.0, true, c)
                .gap(px(6.0))
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap(px(8.0))
                        .child(pill(severity_label(item.severity), tone, PillSize::Small, c))
                        .child(div().flex_1().child(line(item.risk.clone(), fg, muted, true))),
                )
                .child(line(item.mitigation.clone(), c.muted, muted, false))
        }))
        .when(!d.open_questions.is_empty(), |box_| {
            box_.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(4.0))
                    .child(section_label(tr("Open questions"), false, c))
                    .children(d.open_questions.iter().map(|q| line(format!("• {q}"), fg, muted, false))),
            )
        })
}
