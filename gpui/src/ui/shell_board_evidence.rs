//! ShellView handlers for Evidence Viewer (fetch, verdicts, re-verify) and Card Arena.
use crate::client::http::{fetch_bytes, http_base_of};
use crate::i18n::{fill, tr};
use crate::protocol::board::{Card, EvidenceLink, VerdictValue};
use crate::protocol::board_requests::{
    CardArenaDiscardPayload, CardArenaPromotePayload, CardArenaStartPayload, EvidenceLinkPayload,
    VerdictSubmitPayload,
};
use crate::protocol::models::SendMode;
use crate::protocol::requests::SessionSendPayload;
use crate::state::board_state::{
    evidence_view_kind, reverify_message, EvidencePreview, EvidenceViewKind,
};
use crate::ui::board::arena::ArenaHost;
use crate::ui::board::tile::CardTileHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl ArenaHost for ShellView {
    fn on_toggle_arena_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.board.arena_picker_open = open;
        cx.notify();
    }

    fn on_toggle_arena_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        let set = &mut self.state.board.arena_selected_personas;
        if !set.remove(&persona_id) {
            set.insert(persona_id);
        }
        cx.notify();
    }

    fn on_start_arena(&mut self, card_id: String, cx: &mut Context<Self>) {
        let persona_ids: Vec<String> = self.state.board.arena_selected_personas.iter().cloned().collect();
        if !(2..=3).contains(&persona_ids.len()) {
            return;
        }
        self.state.board.arena_picker_open = false;
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardArenaStartPayload { card_id, persona_ids, judge_persona_id: None };
            if let Ok(card) = client.call::<_, Card>("card.arena.start", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(card);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_promote_attempt(&mut self, card_id: String, attempt_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardArenaPromotePayload { card_id, attempt_id };
            if let Ok(card) = client.call::<_, Card>("card.arena.promote", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(card);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_discard_arena(&mut self, card_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardArenaDiscardPayload { card_id };
            if let Ok(card) = client.call::<_, Card>("card.arena.discard", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(card);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_open_arena_session(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>) {
        self.on_open_owner_chat(session_id, window, cx);
    }
}

impl ShellView {
    pub fn open_evidence_viewer(
        &mut self,
        card_id: String,
        evidence_id: String,
        name: String,
        cx: &mut Context<Self>,
    ) {
        self.state.board.open_evidence_id = Some(evidence_id.clone());
        self.state.board.evidence_loading = true;
        self.state.board.evidence_error = None;
        self.state.board.evidence_preview = None;
        self.state.board.pending_verdict = None;
        cx.notify();

        let Some(ep) = self.client.current_endpoint() else {
            self.state.board.evidence_loading = false;
            self.state.board.evidence_error = Some(tr("No connection to the hub.").to_string());
            cx.notify();
            return;
        };
        let base = http_base_of(&ep.url);
        let kind = evidence_view_kind(&name);
        let client = Arc::clone(&self.client);
        let eid = evidence_id.clone();
        cx.spawn(async move |this, cx| {
            let link = client
                .call::<_, EvidenceLink>("evidence.link", &EvidenceLinkPayload { card_id, evidence_id })
                .await;
            let outcome: Result<EvidencePreview, String> = match link {
                Ok(l) => {
                    let full_url = format!("{base}{}", l.path);
                    if matches!(kind, EvidenceViewKind::Video | EvidenceViewKind::External) {
                        Ok(EvidencePreview::external(eid.clone(), name, kind, full_url))
                    } else {
                        let fetch_url = full_url.clone();
                        smol::unblock(move || fetch_bytes(&fetch_url))
                            .await
                            .map(|bytes| EvidencePreview::from_bytes(eid.clone(), name, bytes, Some(full_url)))
                    }
                }
                Err(e) => Err(e.to_string()),
            };
            let _ = this.update(cx, |v, cx| {
                // Ignore stale response if the user already switched to another file or closed the viewer.
                if v.state.board.open_evidence_id.as_deref() != Some(eid.as_str()) {
                    return;
                }
                v.state.board.evidence_loading = false;
                match outcome {
                    Ok(pv) => v.state.board.evidence_preview = Some(pv),
                    Err(e) => v.state.board.evidence_error = Some(e),
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn submit_card_verdict(
        &mut self,
        card_id: String,
        verdict: VerdictValue,
        evidence_id: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let reason = self.board_inputs.verdict_reason.read(cx).value().trim().to_string();
        if reason.is_empty() {
            return;
        }
        self.board_inputs.verdict_reason.update(cx, |s, cx| s.set_value("", window, cx));
        self.state.board.pending_verdict = None;
        let evidence_ids = if evidence_id.is_empty() { vec![] } else { vec![evidence_id] };
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = VerdictSubmitPayload { card_id, verdict, reason, evidence_ids };
            let res = client.call::<_, Card>("verdict.submit", &payload).await;
            let _ = this.update_in(cx, |v, window, cx| {
                match res {
                    Ok(card) => v.state.board.upsert_card(card),
                    Err(e) => window.push_notification(Notification::error(e.to_string()), cx),
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn send_reverify(
        &mut self,
        card_id: String,
        session_id: String,
        actor: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(card) = self.state.board.cards.iter().find(|c| c.id == card_id) else {
            return;
        };
        let text = reverify_message(card);
        let card_title = card.title.clone();
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |_, cx| {
            let payload = SessionSendPayload { session_id, text, mode: SendMode::Queue };
            let res: Result<serde_json::Value, _> = client.call("session.send", &payload).await;
            let _ = cx.update(|window, cx| match res {
                Ok(_) => {
                    let msg = fill(tr("Asked {} to verify «{}» again."), &[&actor, &card_title]);
                    window.push_notification(Notification::info(msg), cx);
                }
                Err(e) => window.push_notification(Notification::error(e.to_string()), cx),
            });
        })
        .detach();
    }
}
