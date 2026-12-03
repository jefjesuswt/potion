//! Inline editor form rendering for a proposed debate outcome (`docs/features/debates.md`, state 5).
use crate::i18n::tr;
use crate::protocol::debate::{RiskSeverity, StoredDebateGoal};
use crate::theme::{theme_colors, PotionColors};
use crate::ui::debate_outcome_edit::{
    new_edit_area, new_edit_input, severity_label, OutcomeEditKind, OutcomeEditorState,
};
use crate::ui::debates::DebateHost;
use crate::ui::kit::{
    banner, card, icon_button, labeled, pill_button, section_label, segment, IconFill, PillVariant,
    SegmentLook, Tone,
};
use gpui_kit::base::{Disableable, TestSupportExt};
use gpui_kit::component::input::{Input, InputState, Textarea, TextareaState};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, Entity, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled,
};

pub fn render_outcome_editor<V: DebateHost>(
    editor: &OutcomeEditorState,
    goal: &StoredDebateGoal,
    dark: bool,
    connected: bool,
    busy: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let fields = match &editor.kind {
        OutcomeEditKind::Choose { winner, reasons, rejected } => {
            render_choose_fields(*winner, goal.options(), reasons, rejected, c, cx).into_any_element()
        }
        OutcomeEditKind::Decision { title, context, decision, consequences } => div()
            .flex()
            .flex_col()
            .gap(px(10.0))
            .child(labeled("Title", Input::new(title).id("debate_edit_title")))
            .child(labeled("Context", Textarea::new(context).h(px(90.0))))
            .child(labeled("Decision", Textarea::new(decision).h(px(90.0))))
            .child(labeled("Consequences", Textarea::new(consequences).h(px(80.0))))
            .into_any_element(),
        OutcomeEditKind::Cards { cards } => render_cards_fields(cards, c, cx).into_any_element(),
        OutcomeEditKind::Risks { items, open_questions } => {
            render_risks_fields(items, open_questions, c, cx).into_any_element()
        }
    };

    div()
        .id("debate_outcome_editor")
        .flex()
        .flex_col()
        .gap(px(12.0))
        .child(section_label(tr("Edit result"), false, c))
        .child(fields)
        .children(editor.error.as_ref().map(|err| {
            banner(Tone::Err, "shield", Label::new(err.clone()), c)
                .id("debate_outcome_error")
                .test_support()
        }))
        .child(
            div()
                .flex()
                .gap(px(8.0))
                .child(
                    pill_button("debate_outcome_save", tr("Save"), PillVariant::Primary)
                        .disabled(!connected || busy)
                        .on_click(cx.listener(|v, _, window, cx| v.on_save_outcome_edit(window, cx))),
                )
                .child(
                    pill_button("debate_outcome_cancel", tr("Cancel"), PillVariant::Ghost)
                        .disabled(busy)
                        .on_click(cx.listener(|v, _, _, cx| v.on_cancel_outcome_edit(cx))),
                ),
        )
        .test_support()
}

fn render_choose_fields<V: DebateHost>(
    winner: usize,
    options: &[String],
    reasons: &Entity<TextareaState>,
    rejected: &[(Entity<InputState>, Entity<InputState>)],
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let winner_chips = div().flex().flex_wrap().gap(px(6.0)).children(options.iter().enumerate().map(
        |(i, opt)| {
            let id = SharedString::from(format!("debate_edit_winner_{i}"));
            segment(id, opt.clone(), winner == i, SegmentLook::Outline, None).on_click(cx.listener(
                move |v, _, _, cx| {
                    if let Some(OutcomeEditorState { kind: OutcomeEditKind::Choose { winner, .. }, .. }) =
                        v.debate_draft_mut().outcome_editor.as_mut()
                    {
                        *winner = i;
                        cx.notify();
                    }
                },
            ))
        },
    ));
    let rej_rows = rejected.iter().enumerate().map(|(i, (opt, why))| {
        div()
            .flex()
            .items_center()
            .gap(px(6.0))
            .child(div().flex_1().child(Input::new(opt).id(SharedString::from(format!("debate_edit_rej_opt_{i}")))))
            .child(div().flex_1().child(Input::new(why).id(SharedString::from(format!("debate_edit_rej_why_{i}")))))
            .child(
                icon_button(SharedString::from(format!("debate_edit_rej_rm_{i}")), "close", 28.0, IconFill::Ghost, false, c)
                    .on_click(cx.listener(move |v, _, _, cx| {
                        if let Some(OutcomeEditorState { kind: OutcomeEditKind::Choose { rejected, .. }, .. }) =
                            v.debate_draft_mut().outcome_editor.as_mut()
                        {
                            if i < rejected.len() { rejected.remove(i); }
                            cx.notify();
                        }
                    })),
            )
    });
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(labeled("Winner", winner_chips))
        .child(labeled("Reasons", Textarea::new(reasons).h(px(90.0))))
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(6.0))
                .child(section_label(tr("Rejected"), false, c))
                .children(rej_rows)
                .child(div().flex().child(
                    pill_button("debate_edit_rej_add", tr("Add rejected"), PillVariant::Ghost).on_click(
                        cx.listener(|v, _, window, cx| {
                            let pair = (new_edit_input("", "Option", window, cx), new_edit_input("", "Why?", window, cx));
                            if let Some(OutcomeEditorState { kind: OutcomeEditKind::Choose { rejected, .. }, .. }) =
                                v.debate_draft_mut().outcome_editor.as_mut()
                            {
                                rejected.push(pair);
                                cx.notify();
                            }
                        }),
                    ),
                )),
        )
}

fn render_cards_fields<V: DebateHost>(
    cards: &[(Entity<InputState>, Entity<TextareaState>)],
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let can_remove = cards.len() > 1;
    let can_add = cards.len() < 8;
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .children(cards.iter().enumerate().map(|(i, (title, body))| {
            card(c.surface2, 12.0, 10.0, true, c)
                .gap(px(6.0))
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap(px(6.0))
                        .child(div().flex_1().child(Input::new(title).id(SharedString::from(format!("debate_edit_card_title_{i}")))))
                        .children(can_remove.then(|| {
                            icon_button(SharedString::from(format!("debate_edit_card_rm_{i}")), "close", 28.0, IconFill::Ghost, false, c)
                                .on_click(cx.listener(move |v, _, _, cx| {
                                    if let Some(OutcomeEditorState { kind: OutcomeEditKind::Cards { cards }, .. }) =
                                        v.debate_draft_mut().outcome_editor.as_mut()
                                    {
                                        if cards.len() > 1 && i < cards.len() { cards.remove(i); }
                                        cx.notify();
                                    }
                                }))
                        })),
                )
                .child(Textarea::new(body).h(px(76.0)))
        }))
        .children(can_add.then(|| {
            div().flex().child(pill_button("debate_edit_card_add", tr("Add card"), PillVariant::Ghost).on_click(
                cx.listener(|v, _, window, cx| {
                    let pair = (new_edit_input("", "Card title…", window, cx), new_edit_area("", "What has to be done", 3, window, cx));
                    if let Some(OutcomeEditorState { kind: OutcomeEditKind::Cards { cards }, .. }) =
                        v.debate_draft_mut().outcome_editor.as_mut()
                    {
                        if cards.len() < 8 { cards.push(pair); }
                        cx.notify();
                    }
                }),
            ))
        }))
}

fn render_risks_fields<V: DebateHost>(
    items: &[(Entity<InputState>, RiskSeverity, Entity<InputState>)],
    open_questions: &Entity<TextareaState>,
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let can_remove = items.len() > 1;
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .children(items.iter().enumerate().map(|(i, (risk, sev, mitigation))| {
            card(c.surface2, 12.0, 10.0, true, c)
                .gap(px(6.0))
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap(px(6.0))
                        .child(div().flex_1().child(Input::new(risk).id(SharedString::from(format!("debate_edit_risk_{i}")))))
                        .children(can_remove.then(|| {
                            icon_button(SharedString::from(format!("debate_edit_risk_rm_{i}")), "close", 28.0, IconFill::Ghost, false, c)
                                .on_click(cx.listener(move |v, _, _, cx| {
                                    if let Some(OutcomeEditorState { kind: OutcomeEditKind::Risks { items, .. }, .. }) =
                                        v.debate_draft_mut().outcome_editor.as_mut()
                                    {
                                        if items.len() > 1 && i < items.len() { items.remove(i); }
                                        cx.notify();
                                    }
                                }))
                        })),
                )
                .child(div().flex().gap(px(6.0)).children(RiskSeverity::ALL.into_iter().map(|opt| {
                    let id = SharedString::from(format!("debate_edit_sev_{i}_{opt:?}"));
                    segment(id, severity_label(opt), *sev == opt, SegmentLook::Outline, None).on_click(
                        cx.listener(move |v, _, _, cx| {
                            if let Some(OutcomeEditorState { kind: OutcomeEditKind::Risks { items, .. }, .. }) =
                                v.debate_draft_mut().outcome_editor.as_mut()
                            {
                                if let Some(row) = items.get_mut(i) { row.1 = opt; }
                                cx.notify();
                            }
                        }),
                    )
                })))
                .child(Input::new(mitigation).id(SharedString::from(format!("debate_edit_mitigation_{i}"))))
        }))
        .child(div().flex().child(pill_button("debate_edit_risk_add", tr("Add risk"), PillVariant::Ghost).on_click(
            cx.listener(|v, _, window, cx| {
                let row = (new_edit_input("", "Risk", window, cx), RiskSeverity::Medium, new_edit_input("", "Mitigation", window, cx));
                if let Some(OutcomeEditorState { kind: OutcomeEditKind::Risks { items, .. }, .. }) =
                    v.debate_draft_mut().outcome_editor.as_mut()
                {
                    items.push(row);
                    cx.notify();
                }
            }),
        )))
        .child(labeled("Open questions", Textarea::new(open_questions).h(px(76.0))))
}
