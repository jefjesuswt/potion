//! BoardView handlers for the evidence viewer (fetch, verdicts, re-verify) and the card arena.
use crate::client::http::fetch_bytes;
use crate::i18n::{fill, tr};
use crate::protocol::board::VerdictValue;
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
use super::view::BoardView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::rc::Rc;

impl ArenaHost for BoardView {
    fn on_toggle_arena_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.arena_picker_open = open;
        cx.notify();
    }

    fn on_toggle_arena_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        let set = &mut self.state.arena_selected_personas;
        if !set.remove(&persona_id) {
            set.insert(persona_id);
        }
        cx.notify();
    }

    fn on_start_arena(&mut self, card_id: String, cx: &mut Context<Self>) {
        let persona_ids: Vec<String> = self.state.arena_selected_personas.iter().cloned().collect();
        if !(2..=3).contains(&persona_ids.len()) {
            return;
        }
        self.state.arena_picker_open = false;
        self.upsert_from(self.api.start_arena(CardArenaStartPayload { card_id, persona_ids, judge_persona_id: None }), cx);
    }

    fn on_promote_attempt(&mut self, card_id: String, attempt_id: String, cx: &mut Context<Self>) {
        self.upsert_from(self.api.promote_attempt(CardArenaPromotePayload { card_id, attempt_id }), cx);
    }

    fn on_discard_arena(&mut self, card_id: String, cx: &mut Context<Self>) {
        self.upsert_from(self.api.discard_arena(CardArenaDiscardPayload { card_id }), cx);
    }

    fn on_open_arena_session(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>) {
        self.on_open_owner_chat(session_id, window, cx);
    }
}

impl BoardView {
    pub fn open_evidence_viewer(
        &mut self,
        card_id: String,
        evidence_id: String,
        name: String,
        cx: &mut Context<Self>,
    ) {
        self.state.open_evidence_id = Some(evidence_id.clone());
        self.state.evidence_loading = true;
        self.state.evidence_error = None;
        self.state.evidence_preview = None;
        self.state.pending_verdict = None;
        cx.notify();

        let Some(base) = self.api.http_base() else {
            self.state.evidence_loading = false;
            self.state.evidence_error = Some(tr("No connection to the hub.").to_string());
            cx.notify();
            return;
        };
        let kind = evidence_view_kind(&name);
        let api = Rc::clone(&self.api);
        let eid = evidence_id.clone();
        cx.spawn(async move |this, cx| {
            let link = api.evidence_link(EvidenceLinkPayload { card_id, evidence_id }).await;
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
                if v.state.open_evidence_id.as_deref() != Some(eid.as_str()) {
                    return;
                }
                v.state.evidence_loading = false;
                match outcome {
                    Ok(pv) => v.state.evidence_preview = Some(pv),
                    Err(e) => v.state.evidence_error = Some(e),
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
        let reason = self.inputs.verdict_reason.read(cx).value().trim().to_string();
        if reason.is_empty() {
            return;
        }
        self.inputs.verdict_reason.update(cx, |s, cx| s.set_value("", window, cx));
        self.state.pending_verdict = None;
        let evidence_ids = if evidence_id.is_empty() { vec![] } else { vec![evidence_id] };
        let api = Rc::clone(&self.api);
        cx.spawn_in(window, async move |this, cx| {
            let payload = VerdictSubmitPayload { card_id, verdict, reason, evidence_ids };
            let res = api.submit_verdict(payload).await;
            let _ = this.update_in(cx, |v, window, cx| {
                match res {
                    Ok(card) => v.state.upsert_card(card),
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
        let Some(card) = self.state.cards.iter().find(|c| c.id == card_id) else {
            return;
        };
        let text = reverify_message(card);
        let card_title = card.title.clone();
        let api = Rc::clone(&self.api);
        cx.spawn_in(window, async move |_, cx| {
            let payload = SessionSendPayload { session_id, text, mode: SendMode::Queue };
            let res = api.send_to_session(payload).await;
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
