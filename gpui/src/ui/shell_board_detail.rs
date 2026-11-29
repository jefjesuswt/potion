//! ShellView CardDetailHost implementation: moves, block reason, assign, review, gates, comments, rules.
use crate::i18n::{fill, tr};
use crate::protocol::board::{Card, CardStatus, VerdictValue};
use crate::protocol::board_requests::{
    CardAssignPayload, CardCommentPayload, CardCreatePayload, CardRerunGatePayload,
    CardReviewPayload,
};
use crate::protocol::models::SessionSummary;
use crate::state::board_state::rule_card_payload;
use crate::ui::board::detail::CardDetailHost;
use crate::ui::board::inputs::BoardInputs;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl CardDetailHost for ShellView {
    fn board_inputs(&self) -> &BoardInputs {
        &self.board_inputs
    }

    fn on_close_detail(&mut self, cx: &mut Context<Self>) {
        self.state.board.select_card(None);
        cx.notify();
    }

    fn on_move_card(&mut self, card_id: String, to: CardStatus, cx: &mut Context<Self>) {
        if to == CardStatus::Blocked {
            self.state.board.blocking_card_id = Some(card_id);
            cx.notify();
            return;
        }
        self.send_card_move(card_id, to, None, cx);
    }

    fn on_block_card(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let reason = self.board_inputs.block_reason.read(cx).value().trim().to_string();
        if reason.is_empty() {
            return;
        }
        self.board_inputs.block_reason.update(cx, |s, cx| s.set_value("", window, cx));
        self.state.board.blocking_card_id = None;
        self.send_card_move(card_id, CardStatus::Blocked, Some(reason), cx);
    }

    fn on_cancel_block(&mut self, cx: &mut Context<Self>) {
        self.state.board.blocking_card_id = None;
        cx.notify();
    }

    fn on_toggle_assign_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.board.assign_picker_open = open;
        if open {
            self.state.board.review_picker_open = false;
        }
        cx.notify();
    }

    fn on_toggle_assignee(&mut self, card_id: String, persona_id: String, cx: &mut Context<Self>) {
        let Some(card) = self.state.board.cards.iter().find(|c| c.id == card_id) else {
            return;
        };
        let mut next = card.assignees.clone();
        if let Some(pos) = next.iter().position(|id| id == &persona_id) {
            next.remove(pos);
        } else {
            next.push(persona_id);
        }
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardAssignPayload {
                card_id,
                owner_session_id: None,
                assignees: Some(next),
            };
            if let Ok(updated) = client.call::<_, Card>("card.assign", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(updated);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_toggle_review_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.board.review_picker_open = open;
        if open {
            self.state.board.assign_picker_open = false;
        }
        cx.notify();
    }

    fn on_request_review(
        &mut self,
        card_id: String,
        persona_id: String,
        persona_name: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.state.board.review_picker_open = false;
        let card_title = self
            .state
            .board
            .cards
            .iter()
            .find(|c| c.id == card_id)
            .map(|c| c.title.clone())
            .unwrap_or_default();
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = CardReviewPayload { card_id, persona_id };
            let res = client.call::<_, SessionSummary>("card.review", &payload).await;
            let _ = this.update_in(cx, |v, window, cx| {
                match res {
                    Ok(session) => {
                        v.state.upsert_session(session);
                        let msg = fill(
                            tr("{} is reviewing «{}». The verdict lands on the card."),
                            &[&persona_name, &card_title],
                        );
                        window.push_notification(Notification::info(msg), cx);
                    }
                    Err(e) => {
                        window.push_notification(Notification::error(e.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_rerun_gate(&mut self, card_id: String, gate: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardRerunGatePayload { card_id, gate };
            if let Ok(card) = client.call::<_, Card>("card.rerunGate", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(card);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_toggle_gate_output(&mut self, gate: String, cx: &mut Context<Self>) {
        if !self.state.board.collapsed_gate_outputs.remove(&gate) {
            self.state.board.collapsed_gate_outputs.insert(gate);
        }
        cx.notify();
    }

    fn on_toggle_gate_history(&mut self, cx: &mut Context<Self>) {
        self.state.board.expanded_gate_history = !self.state.board.expanded_gate_history;
        cx.notify();
    }

    fn on_open_evidence(&mut self, card_id: String, evidence_id: String, name: String, cx: &mut Context<Self>) {
        self.open_evidence_viewer(card_id, evidence_id, name, cx);
    }

    fn on_close_evidence(&mut self, cx: &mut Context<Self>) {
        self.state.board.open_evidence_id = None;
        self.state.board.evidence_loading = false;
        self.state.board.evidence_preview = None;
        self.state.board.evidence_error = None;
        self.state.board.pending_verdict = None;
        cx.notify();
    }

    fn on_open_evidence_external(&mut self, url: String, cx: &mut Context<Self>) {
        cx.open_url(&url);
    }

    fn on_pick_verdict(&mut self, verdict: Option<VerdictValue>, cx: &mut Context<Self>) {
        self.state.board.pending_verdict = verdict;
        cx.notify();
    }

    fn on_submit_verdict(
        &mut self,
        card_id: String,
        verdict: VerdictValue,
        evidence_id: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.submit_card_verdict(card_id, verdict, evidence_id, window, cx);
    }

    fn on_reverify_card(
        &mut self,
        card_id: String,
        session_id: String,
        actor: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.send_reverify(card_id, session_id, actor, window, cx);
    }

    fn on_make_rule(&mut self, card_id: String, mistake: String, window: &mut Window, cx: &mut Context<Self>) {
        let Some(source) = self.state.board.cards.iter().find(|c| c.id == card_id).cloned() else {
            return;
        };
        let (title, body) = rule_card_payload(&source, &mistake);
        let title_note = title.clone();
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = CardCreatePayload { project_dir: source.project_dir, title, body, feature: None };
            if let Ok(created) = client.call::<_, Card>("card.create", &payload).await {
                let _ = this.update_in(cx, |v, window, cx| {
                    v.state.board.upsert_card(created);
                    let msg = fill(tr("Added to Backlog: «{}»"), &[&title_note]);
                    window.push_notification(Notification::info(msg), cx);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_add_comment(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.board_inputs.comment.read(cx).value().to_string();
        if text.trim().is_empty() {
            return;
        }
        self.board_inputs.comment.update(cx, |s, cx| s.set_value("", window, cx));
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(card) = client.call::<_, Card>("card.comment", &CardCommentPayload { card_id, text }).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(card);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
