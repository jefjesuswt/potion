use crate::i18n::{fill, tr};
use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::{card, empty_hint, pill_button, section_label, PillVariant};
use gpui_kit::component::label::Label;
use gpui_kit::component::Sizable;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    SharedString, Styled,
};

pub trait MemoryHost: Sized + 'static {
    fn on_run_reflect(&mut self, cx: &mut Context<Self>);
    fn on_resolve_proposal(
        &mut self,
        proposal_id: String,
        decision: MemoryProposalDecision,
        cx: &mut Context<Self>,
    );
}

pub const MEMORY_EMPTY_TITLE: &str = "No learnings to review";

/// True when the hub rejected an approval because the persona's MEMORY.md hit `MEMORY_MAX`.
pub fn is_memory_full_error(msg: &str) -> bool {
    let low = msg.to_lowercase();
    low.contains("memory.md is full")
        || low.contains("memory_max")
        || low.contains("la memoria no cabe")
}

/// "Learnings to review" section embedded in Settings → Knowledge.
pub fn render_proposals_section<V: MemoryHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let pending: Vec<&MemoryProposal> = state.phase4.pending_proposals().collect();

    let body: AnyElement = if pending.is_empty() {
        div()
            .py(px(12.0))
            .child(empty_hint(tr(MEMORY_EMPTY_TITLE), c).text_sm().id("memory_proposals_empty"))
            .into_any_element()
    } else {
        let mut rows = Vec::with_capacity(pending.len());
        for proposal in pending {
            rows.push(proposal_row(host, proposal, state, cx));
        }
        div()
            .id("memory_proposals_list")
            .py(px(8.0))
            .flex()
            .flex_col()
            .gap(px(8.0))
            .children(rows)
            .into_any_element()
    };

    let header = div()
        .flex()
        .items_center()
        .justify_between()
        .gap(px(8.0))
        .px(px(4.0))
        .child(section_label(tr("Learnings to review"), true, c))
        .child(
            pill_button("memory_reflect_run", tr("Look for learnings"), PillVariant::Outline)
                .small()
                .on_click(cx.listener(|view, _, _, cx| view.on_run_reflect(cx))),
        );

    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(header)
        .child(
            card(c.surface, 20.0, 16.0, false, c)
                .py(px(4.0))
                .gap(px(8.0))
                .children(state.phase4.memory_error.as_ref().map(|error| {
                    div().pt(px(8.0)).child(
                        Label::new(error.clone())
                            .id("memory_proposals_error")
                            .text_sm()
                            .text_color(c.err),
                    )
                }))
                .child(body),
        )
}

fn proposal_row<V: MemoryHost>(
    _host: &V,
    proposal: &MemoryProposal,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(state.dark_mode);
    let approve_id = proposal.id.clone();
    let reject_id = proposal.id.clone();
    let persona = state
        .personas
        .iter()
        .find(|p| p.id == proposal.persona_id)
        .map(|p| p.name.clone())
        .unwrap_or_else(|| proposal.persona_id.clone());

    let replaces_box = (!proposal.replaces.is_empty()).then(|| {
        let count = proposal.replaces.len();
        let heading = if count == 1 {
            tr("Replaces 1 line").to_string()
        } else {
            fill(tr("Replaces {} lines"), &[&count.to_string()])
        };
        card(c.bg, 8.0, 8.0, true, c)
            .gap(px(3.0))
            .child(
                Label::new(heading)
                    .id(SharedString::from(format!("memory_proposal_replaces_{}", proposal.id)))
                    .text_xs()
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(c.warn),
            )
            .children(
                proposal
                    .replaces
                    .iter()
                    .map(|line| Label::new(line.clone()).text_xs().text_color(c.muted)),
            )
    });

    card(c.surface2, 10.0, 10.0, true, c)
        .id(SharedString::from(format!("memory_proposal_{}", proposal.id)))
        .gap(px(5.0))
        .child(Label::new(proposal.line.clone()).font_weight(FontWeight::MEDIUM))
        .child(Label::new(proposal.reason.clone()).text_color(c.muted))
        .children(replaces_box)
        .child(Label::new(format!("{}: {persona}", tr("Persona"))).text_xs())
        .child(
            div()
                .flex()
                .gap(px(6.0))
                .child(
                    pill_button(
                        SharedString::from(format!("memory_approve_{approve_id}")),
                        tr("Approve"),
                        PillVariant::Primary,
                    )
                    .small()
                    .on_click(cx.listener(move |view, _, _, cx| {
                        view.on_resolve_proposal(
                            approve_id.clone(),
                            MemoryProposalDecision::Approve,
                            cx,
                        );
                    })),
                )
                .child(
                    pill_button(
                        SharedString::from(format!("memory_reject_{reject_id}")),
                        tr("Reject"),
                        PillVariant::Danger,
                    )
                    .small()
                    .on_click(cx.listener(move |view, _, _, cx| {
                        view.on_resolve_proposal(
                            reject_id.clone(),
                            MemoryProposalDecision::Reject,
                            cx,
                        );
                    })),
                ),
        )
}
