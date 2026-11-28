use crate::i18n::{fill, tr};
use crate::protocol::board_requests::{MemoryProposalResolvePayload, MemoryReflectPayload};
use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision};
use crate::ui::memory::{is_memory_full_error, MemoryHost};
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use std::sync::Arc;

impl MemoryHost for ShellView {
    fn on_run_reflect(&mut self, cx: &mut Context<Self>) {
        let Some(session_id) = self.state.active_session().map(|s| s.id.clone()) else {
            self.state.phase4.memory_error =
                Some(tr("Open a session with some activity to look for learnings.").to_string());
            cx.notify();
            return;
        };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, Vec<MemoryProposal>>(
                    "memory.reflect",
                    &MemoryReflectPayload { session_id },
                )
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(list) => {
                        for proposal in list {
                            view.state.phase4.upsert_proposal(proposal);
                        }
                        view.state.phase4.memory_error = None;
                    }
                    Err(error) => {
                        view.state.phase4.memory_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_resolve_proposal(
        &mut self,
        proposal_id: String,
        decision: MemoryProposalDecision,
        cx: &mut Context<Self>,
    ) {
        let proposal_persona_id = self
            .state
            .phase4
            .memory_proposals
            .iter()
            .find(|p| p.id == proposal_id)
            .map(|p| p.persona_id.clone());
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = MemoryProposalResolvePayload {
                proposal_id,
                decision,
            };
            let result = client
                .call::<_, MemoryProposal>("memory.proposal.resolve", &payload)
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(proposal) => {
                        let pid = proposal.persona_id.clone();
                        view.state.phase4.upsert_proposal(proposal);
                        view.state.phase4.memory_error = None;
                        if decision == MemoryProposalDecision::Approve
                            && (view.state.phase4.persona_profiles.contains_key(&pid)
                                || view.state.phase4.knowledge_expanded.as_deref() == Some(pid.as_str()))
                        {
                            view.refresh_knowledge_persona(pid, cx);
                        }
                    }
                    Err(error) => {
                        let err_text = error.to_string();
                        if decision == MemoryProposalDecision::Approve
                            && is_memory_full_error(&err_text)
                        {
                            if let Some(pid) = proposal_persona_id {
                                let name = view
                                    .state
                                    .personas
                                    .iter()
                                    .find(|p| p.id == pid)
                                    .map(|p| p.name.clone())
                                    .unwrap_or_else(|| pid.clone());
                                view.state.phase4.memory_error = Some(fill(
                                    tr("MEMORY.md of {} is full: trim it above first"),
                                    &[&name],
                                ));
                                view.open_knowledge_persona(pid, cx);
                                return;
                            }
                        }
                        view.state.phase4.memory_error = Some(err_text);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}
