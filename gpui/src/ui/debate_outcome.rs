//! Debate outcome card for all lifecycle states (`docs/features/debates.md`, states 3–8).
use crate::i18n::{fill, tr};
use crate::protocol::debate::{
    Debate, DebateOutcome, DebateOutcomeApplied, DebateOutcomeStatus,
};
use crate::protocol::persona::PersonaSummary;
use crate::theme::{theme_colors, PotionColors, FONT_MONO};
use crate::ui::debate_outcome_form::render_outcome_editor;
use crate::ui::debate_outcome_views::render_draft;
use crate::ui::debates::DebateHost;
use crate::ui::kit::{banner, card, pill, pill_button, PillSize, PillVariant, Tone};
use crate::ui::mascot::{animated_mascot_for, MascotState};
use gpui_kit::base::{Disableable, TestSupportExt};
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    Styled,
};

pub fn render_debate_outcome<V: DebateHost>(
    host: &V,
    d: &Debate,
    outcome: &DebateOutcome,
    personas: &[PersonaSummary],
    dark: bool,
    connected: bool,
    cx: &mut Context<V>,
) -> AnyElement {
    let c = theme_colors(dark);
    let draft_state = host.debate_draft();
    let busy = draft_state.outcome_busy;
    let did = d.id.clone();

    match outcome.status {
        DebateOutcomeStatus::Drafting => {
            let moderator = personas.iter().find(|p| p.id == outcome.moderator_id);
            let name = moderator.map_or(outcome.moderator_id.as_str(), |p| p.name.as_str());
            card(c.surface, 16.0, 14.0, true, c)
                .id("debate_outcome_drafting")
                .w_full()
                .flex_row()
                .items_center()
                .gap(px(12.0))
                .child(animated_mascot_for(
                    format!("debate_outcome_drafting:{}", d.id),
                    moderator,
                    40.0,
                    dark,
                    MascotState::Writing,
                ))
                .child(Label::new(fill(tr("{} is drafting the result…"), &[name])).text_color(c.fg))
                .test_support()
                .into_any_element()
        }
        DebateOutcomeStatus::Failed => render_failed(host, d, outcome, connected, busy, c, cx),
        DebateOutcomeStatus::Proposed => {
            if let Some(editor) = draft_state.outcome_editor.as_ref().filter(|e| e.debate_id == d.id) {
                return card(c.surface, 16.0, 14.0, true, c)
                    .id("debate_outcome")
                    .w_full()
                    .child(render_outcome_editor(editor, &d.goal, dark, connected, busy, cx))
                    .test_support()
                    .into_any_element();
            }
            let (did_app, did_edit, did_disc) = (did.clone(), did.clone(), did);
            card(c.surface, 16.0, 14.0, true, c)
                .id("debate_outcome")
                .w_full()
                .gap(px(12.0))
                .child(outcome_header(tr("Proposed result"), tr("Result ready"), Tone::Ok, c.fg, c))
                .children(outcome.draft.as_ref().map(|dr| render_draft(&d.goal, dr, false, c)))
                .children(error_banner(draft_state.outcome_error.as_deref(), c))
                .child(
                    div()
                        .flex()
                        .flex_wrap()
                        .gap(px(8.0))
                        .child(
                            pill_button("debate_outcome_approve", tr("Approve"), PillVariant::Primary)
                                .disabled(!connected || busy)
                                .on_click(cx.listener(move |v, _, _, cx| {
                                    v.on_approve_outcome(did_app.clone(), cx)
                                })),
                        )
                        .child(
                            pill_button("debate_outcome_edit", tr("Edit"), PillVariant::Outline)
                                .disabled(!connected || busy)
                                .on_click(cx.listener(move |v, _, window, cx| {
                                    v.on_edit_outcome(did_edit.clone(), window, cx)
                                })),
                        )
                        .child(
                            pill_button("debate_outcome_discard", tr("Discard"), PillVariant::Ghost)
                                .disabled(!connected || busy)
                                .on_click(cx.listener(move |v, _, _, cx| {
                                    v.on_discard_outcome(did_disc.clone(), cx)
                                })),
                        ),
                )
                .test_support()
                .into_any_element()
        }
        DebateOutcomeStatus::Approved => card(c.surface, 16.0, 14.0, true, c)
            .id("debate_outcome")
            .w_full()
            .gap(px(12.0))
            .child(outcome_header(tr("Approved result"), tr("Approved"), Tone::Ok, c.fg, c))
            .children(outcome.draft.as_ref().map(|dr| render_draft(&d.goal, dr, false, c)))
            .children(outcome.applied.as_ref().map(|ap| render_applied(ap, c, cx)))
            .test_support()
            .into_any_element(),
        DebateOutcomeStatus::Discarded => card(c.surface, 16.0, 14.0, true, c)
            .id("debate_outcome")
            .w_full()
            .gap(px(12.0))
            .child(outcome_header(tr("Result"), tr("Discarded"), Tone::Neutral, c.muted, c))
            .children(outcome.draft.as_ref().map(|dr| {
                div().opacity(0.6).line_through().child(render_draft(&d.goal, dr, true, c))
            }))
            .children(error_banner(draft_state.outcome_error.as_deref(), c))
            .child(div().flex().child(
                pill_button("debate_outcome_redraft", tr("Draft again"), PillVariant::Outline)
                    .disabled(!connected || busy)
                    .on_click(cx.listener(move |v, _, _, cx| v.on_redraft_outcome(did.clone(), cx))),
            ))
            .test_support()
            .into_any_element(),
    }
}

fn outcome_header(
    title: &'static str,
    badge: &'static str,
    tone: Tone,
    title_color: gpui_kit::Hsla,
    c: PotionColors,
) -> impl IntoElement {
    div()
        .flex()
        .items_center()
        .justify_between()
        .gap(px(8.0))
        .child(Label::new(title).font_weight(FontWeight::MEDIUM).text_color(title_color))
        .child(pill(badge, tone, PillSize::Small, c))
}

fn error_banner(err: Option<&str>, c: PotionColors) -> Option<AnyElement> {
    err.map(|e| {
        banner(Tone::Err, "shield", Label::new(e.to_string()), c)
            .id("debate_outcome_error")
            .test_support()
            .into_any_element()
    })
}

fn render_failed<V: DebateHost>(
    host: &V,
    d: &Debate,
    outcome: &DebateOutcome,
    connected: bool,
    busy: bool,
    c: PotionColors,
    cx: &mut Context<V>,
) -> AnyElement {
    let draft_state = host.debate_draft();
    let expanded = draft_state.raw_expanded.contains(&d.id);
    let raw = outcome.raw.as_deref().filter(|s| !s.trim().is_empty());
    let (did, did_toggle) = (d.id.clone(), d.id.clone());

    card(c.surface, 16.0, 14.0, true, c)
        .id("debate_outcome_failed")
        .w_full()
        .gap(px(10.0))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(pill(tr("Failed"), Tone::Err, PillSize::Small, c))
                .child(
                    Label::new(tr("Couldn't get a valid result"))
                        .font_weight(FontWeight::MEDIUM)
                        .text_color(c.fg),
                ),
        )
        .children(
            outcome
                .error
                .as_deref()
                .filter(|s| !s.is_empty())
                .map(|e| Label::new(e.to_string()).text_color(c.muted).whitespace_normal()),
        )
        .children(raw.map(|raw_text| {
            div()
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(div().flex().child(
                    pill_button(
                        "debate_outcome_raw_toggle",
                        if expanded { tr("Hide raw output") } else { tr("Show raw output") },
                        PillVariant::Ghost,
                    )
                    .on_click(cx.listener(move |v, _, _, cx| {
                        let set = &mut v.debate_draft_mut().raw_expanded;
                        if !set.remove(&did_toggle) {
                            set.insert(did_toggle.clone());
                        }
                        cx.notify();
                    })),
                ))
                .when(expanded, |box_| {
                    box_.child(
                        div()
                            .id("debate_outcome_raw")
                            .p(px(10.0))
                            .rounded(px(10.0))
                            .bg(c.surface2)
                            .font_family(FONT_MONO)
                            .child(Label::new(raw_text.to_string()).text_color(c.muted).whitespace_normal())
                            .test_support(),
                    )
                })
        }))
        .children(error_banner(draft_state.outcome_error.as_deref(), c))
        .child(div().flex().child(
            pill_button("debate_outcome_redraft", tr("Draft again"), PillVariant::Primary)
                .disabled(!connected || busy)
                .on_click(cx.listener(move |v, _, _, cx| v.on_redraft_outcome(did.clone(), cx))),
        ))
        .test_support()
        .into_any_element()
}

fn render_applied<V: DebateHost>(
    applied: &DebateOutcomeApplied,
    c: PotionColors,
    cx: &mut Context<V>,
) -> AnyElement {
    match applied {
        DebateOutcomeApplied::Path { path } => {
            banner(Tone::Ok, "check", Label::new(fill(tr("Saved {}"), &[path])), c)
                .id("debate_outcome_applied")
                .test_support()
                .into_any_element()
        }
        DebateOutcomeApplied::CardIds { card_ids } => banner(
            Tone::Ok,
            "check",
            Label::new(fill(tr("{} cards added to Backlog"), &[&card_ids.len().to_string()])),
            c,
        )
        .id("debate_outcome_applied")
        .child(
            pill_button("debate_outcome_open_board", tr("Open board"), PillVariant::Outline)
                .on_click(cx.listener(|v, _, _, cx| v.on_open_board_from_debate(cx))),
        )
        .test_support()
        .into_any_element(),
        DebateOutcomeApplied::Saved { .. } => {
            banner(Tone::Ok, "check", Label::new(tr("Choice saved")), c)
                .id("debate_outcome_applied")
                .test_support()
                .into_any_element()
        }
    }
}
