use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::phase4_layout::empty_state;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled,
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

pub const MEMORY_EMPTY_TITLE: &str = "No hay aprendizajes pendientes";

pub fn render_memory_area<V: MemoryHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let pending: Vec<&MemoryProposal> = state.phase4.pending_proposals().collect();

    let list: gpui_kit::AnyElement = if pending.is_empty() {
        empty_state(
            "memory_proposals_empty",
            MEMORY_EMPTY_TITLE,
            "Al terminar una sesión, las personas con «reflect» activado proponen líneas para su MEMORY.md. Aquí apruebas o rechazas cada una antes de guardarla. «Buscar aprendizajes» lo lanza ahora.",
            state.dark_mode,
        )
        .into_any_element()
    } else {
        let mut rows = Vec::with_capacity(pending.len());
        for proposal in pending {
            rows.push(proposal_row(host, proposal, state, cx));
        }
        div()
            .id("memory_proposals_list")
            .flex()
            .flex_col()
            .gap(px(8.0))
            .children(rows)
            .into_any_element()
    };

    div()
        .size_full()
        .bg(c.bg)
        .text_color(c.fg)
        .flex()
        .flex_col()
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .px(px(14.0))
                .py(px(10.0))
                .border_b_1()
                .border_color(c.border)
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .child(Label::new("Memoria Reflect").font_weight(FontWeight::SEMIBOLD))
                        .child(Label::new("Propuestas para MEMORY.md").text_xs()),
                )
                .child(
                    Button::new("memory_reflect_run")
                        .primary()
                        .label("Buscar aprendizajes")
                        .on_click(cx.listener(|view, _, _, cx| view.on_run_reflect(cx))),
                ),
        )
        .children(
            state
                .phase4
                .memory_error
                .as_ref()
                .map(|error| Label::new(error.clone()).id("memory_proposals_error").text_color(c.err)),
        )
        .child(
            div()
                .id("memory_scroll")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .p(px(14.0))
                .child(list),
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

    div()
        .id(SharedString::from(format!("memory_proposal_{}", proposal.id)))
        .flex()
        .flex_col()
        .gap(px(5.0))
        .p(px(10.0))
        .rounded(px(10.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .child(Label::new(proposal.line.clone()).font_weight(FontWeight::MEDIUM))
        .child(Label::new(proposal.reason.clone()).text_color(c.muted))
        .child(Label::new(format!("Persona: {persona}")).text_xs())
        .child(
            div()
                .flex()
                .gap(px(6.0))
                .child(
                    Button::new(SharedString::from(format!(
                        "memory_approve_{}",
                        approve_id
                    )))
                    .primary()
                    .label("Aprobar")
                    .on_click(cx.listener(move |view, _, _, cx| {
                        view.on_resolve_proposal(
                            approve_id.clone(),
                            MemoryProposalDecision::Approve,
                            cx,
                        );
                    })),
                )
                .child(
                    Button::new(SharedString::from(format!("memory_reject_{}", reject_id)))
                        .danger()
                        .label("Rechazar")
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
