//! BoardView card detail: moves, block reason, assign, review, gates, comments, rules.
use crate::i18n::{fill, tr};
use crate::protocol::board::{CardStatus, VerdictValue};
use crate::protocol::board_requests::{
    CardArchivePayload, CardAssignPayload, CardCommentPayload, CardCreatePayload, CardRerunGatePayload,
    CardReviewPayload,
};
use crate::protocol::models::SendMode;
use crate::protocol::requests::SessionSendPayload;
use crate::state::board_state::{rule_card_payload, should_clear_steer, steer_target};
use crate::ui::board::detail::CardDetailHost;
use crate::ui::board::inputs::BoardInputs;
use super::view::{BoardEvent, BoardView};
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::rc::Rc;

impl CardDetailHost for BoardView {
    fn board_inputs(&self) -> &BoardInputs {
        &self.inputs
    }

    fn on_close_detail(&mut self, cx: &mut Context<Self>) {
        self.state.select_card(None);
        cx.notify();
    }

    fn on_move_card(&mut self, card_id: String, to: CardStatus, cx: &mut Context<Self>) {
        if to == CardStatus::Blocked {
            self.state.blocking_card_id = Some(card_id);
            cx.notify();
            return;
        }
        self.send_card_move(card_id, to, None, cx);
    }

    fn on_block_card(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let reason = self.inputs.block_reason.read(cx).value().trim().to_string();
        if reason.is_empty() {
            return;
        }
        self.inputs.block_reason.update(cx, |s, cx| s.set_value("", window, cx));
        self.state.blocking_card_id = None;
        self.send_card_move(card_id, CardStatus::Blocked, Some(reason), cx);
    }

    fn on_cancel_block(&mut self, cx: &mut Context<Self>) {
        self.state.blocking_card_id = None;
        cx.notify();
    }

    fn on_toggle_assign_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.assign_picker_open = open;
        if open {
            self.state.review_picker_open = false;
        }
        cx.notify();
    }

    fn on_toggle_assignee(&mut self, card_id: String, persona_id: String, cx: &mut Context<Self>) {
        let Some(card) = self.state.cards.iter().find(|c| c.id == card_id) else {
            return;
        };
        let mut next = card.assignees.clone();
        if let Some(pos) = next.iter().position(|id| id == &persona_id) {
            next.remove(pos);
        } else {
            next.push(persona_id);
        }
        let payload = CardAssignPayload { card_id, owner_session_id: None, assignees: Some(next) };
        self.upsert_from(self.api.assign(payload), cx);
    }

    fn on_toggle_review_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.review_picker_open = open;
        if open {
            self.state.assign_picker_open = false;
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
        self.state.review_picker_open = false;
        let card_title = self
            .state
            .cards
            .iter()
            .find(|c| c.id == card_id)
            .map(|c| c.title.clone())
            .unwrap_or_default();
        cx.notify();
        let api = Rc::clone(&self.api);
        cx.spawn_in(window, async move |this, cx| {
            let payload = CardReviewPayload { card_id, persona_id };
            let res = api.review(payload).await;
            let _ = this.update_in(cx, |_, window, cx| {
                match res {
                    Ok(session) => {
                        cx.emit(BoardEvent::SessionStarted(session));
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
        self.upsert_from(self.api.rerun_gate(CardRerunGatePayload { card_id, gate }), cx);
    }

    fn on_toggle_gate_output(&mut self, gate: String, cx: &mut Context<Self>) {
        if !self.state.collapsed_gate_outputs.remove(&gate) {
            self.state.collapsed_gate_outputs.insert(gate);
        }
        cx.notify();
    }

    fn on_toggle_gate_history(&mut self, cx: &mut Context<Self>) {
        self.state.expanded_gate_history = !self.state.expanded_gate_history;
        cx.notify();
    }

    fn on_open_evidence(&mut self, card_id: String, evidence_id: String, name: String, cx: &mut Context<Self>) {
        self.open_evidence_viewer(card_id, evidence_id, name, cx);
    }

    fn on_close_evidence(&mut self, cx: &mut Context<Self>) {
        self.state.open_evidence_id = None;
        self.state.evidence_loading = false;
        self.state.evidence_preview = None;
        self.state.evidence_error = None;
        self.state.pending_verdict = None;
        cx.notify();
    }

    fn on_open_evidence_external(&mut self, url: String, cx: &mut Context<Self>) {
        cx.open_url(&url);
    }

    fn on_pick_verdict(&mut self, verdict: Option<VerdictValue>, cx: &mut Context<Self>) {
        self.state.pending_verdict = verdict;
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
        let Some(source) = self.state.cards.iter().find(|c| c.id == card_id).cloned() else {
            return;
        };
        let (title, body) = rule_card_payload(&source, &mistake);
        let title_note = title.clone();
        let api = Rc::clone(&self.api);
        cx.spawn_in(window, async move |this, cx| {
            let payload = CardCreatePayload { project_dir: source.project_dir, title, body, feature: None };
            if let Ok(created) = api.create_card(payload).await {
                let _ = this.update_in(cx, |v, window, cx| {
                    v.state.upsert_card(created);
                    let msg = fill(tr("Added to Backlog: «{}»"), &[&title_note]);
                    window.push_notification(Notification::info(msg), cx);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_add_comment(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.inputs.comment.read(cx).value().to_string();
        if text.trim().is_empty() {
            return;
        }
        self.inputs.comment.update(cx, |s, cx| s.set_value("", window, cx));
        self.upsert_from(self.api.comment(CardCommentPayload { card_id, text }), cx);
    }

    fn on_steer_worker(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.inputs.steer.read(cx).value().trim().to_string();
        if text.is_empty() {
            return;
        }
        if self.state.steer_sending.as_deref() == Some(card_id.as_str()) {
            return;
        }
        let Some(card) = self.state.cards.iter().find(|c| c.id == card_id) else {
            return;
        };
        let Some(target) = steer_target(card, &self.context.sessions) else {
            window.push_notification(
                Notification::error(tr("The worker is no longer available.")),
                cx,
            );
            return;
        };
        let session_id = target.id.clone();
        let target_persona = target.persona_id.clone();
        let sent_card = card_id.clone();
        self.state.steer_sending = Some(card_id);
        cx.notify();
        let api = Rc::clone(&self.api);
        cx.spawn_in(window, async move |this, cx| {
            let sent_text = text.clone();
            let payload = SessionSendPayload { session_id, text, mode: SendMode::Steer };
            let res = api.send_to_session(payload).await;
            let _ = this.update_in(cx, |v, window, cx| {
                v.state.steer_sending = None;
                match res {
                    Ok(_) => {
                        let cur = v.inputs.steer.read(cx).value().to_string();
                        if should_clear_steer(v.state.selected_card_id.as_deref(), &sent_card, &cur, &sent_text) {
                            v.inputs.steer.update(cx, |s, cx| s.set_value("", window, cx));
                        }
                        let who = v
                            .context
                            .personas
                            .iter()
                            .find(|p| p.id == target_persona)
                            .map(|p| p.name.clone())
                            .unwrap_or_else(|| "worker".to_string());
                        window.push_notification(
                            Notification::info(fill(tr("Sent to {}."), &[&who])),
                            cx,
                        );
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

    fn on_archive_card(&mut self, card_id: String, cx: &mut Context<Self>) {
        self.upsert_from(self.api.archive_card(CardArchivePayload { card_id }), cx);
    }

    fn on_unarchive_card(&mut self, card_id: String, cx: &mut Context<Self>) {
        self.upsert_from(self.api.unarchive_card(CardArchivePayload { card_id }), cx);
    }
}
