use crate::client::http::{fetch_bytes, http_base_of};
use crate::protocol::board::{Card, CardStatus, EvidenceLink};
use crate::protocol::board_requests::{
    BoardGetPayload, CardArenaDiscardPayload, CardArenaPromotePayload, CardArenaStartPayload,
    CardCommentPayload, CardCreatePayload, CardMovePayload, CardRerunGatePayload,
    EvidenceLinkPayload,
};
use crate::state::app_state::AppRoute;
use crate::state::board_state::EvidencePreview;
use crate::ui::board::arena::ArenaHost;
use crate::ui::board::detail::CardDetailHost;
use crate::ui::board::tile::CardTileHost;
use crate::ui::board::BoardHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::input::InputState;
use gpui_kit::{Context, Entity, Window};
use std::sync::Arc;

impl BoardHost for ShellView {
    fn on_set_board_filter(&mut self, filter: crate::state::board_state::BoardFilter, cx: &mut Context<Self>) {
        self.state.board.filter = filter;
        cx.notify();
    }

    fn new_card_title_input(&self) -> &Entity<InputState> {
        &self.board_title_input
    }

    fn on_refresh_board(&mut self, cx: &mut Context<Self>) {
        self.load_board(cx);
    }

    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.board.creating_card = open;
        cx.notify();
    }

    fn on_create_card(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let title = self.board_title_input.read(cx).value().to_string();
        if title.trim().is_empty() {
            return;
        }
        let project_dir = self
            .state
            .active_session()
            .map(|s| s.project_dir.clone())
            .filter(|d| !d.is_empty())
            .or_else(|| self.state.board.cards.first().map(|c| c.project_dir.clone()))
            .unwrap_or_else(|| ".".to_string());
        self.board_title_input.update(cx, |s, cx| s.set_value("", window, cx));
        self.state.board.creating_card = false;
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardCreatePayload { project_dir, title, body: String::new(), feature: None };
            if let Ok(card) = client.call::<_, Card>("card.create", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(card);
                    cx.notify();
                });
            }
        })
        .detach();
        cx.notify();
    }
}

impl CardTileHost for ShellView {
    fn on_select_card(&mut self, card_id: String, cx: &mut Context<Self>) {
        self.state.board.select_card(Some(card_id));
        cx.notify();
    }

    fn on_open_owner_chat(&mut self, session_id: String, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Chat {
            session_id: Some(session_id.clone()),
            persona_id: None,
        };
        cx.notify();
        self.load_history(session_id, cx);
    }
}

impl CardDetailHost for ShellView {
    fn comment_input(&self) -> &Entity<InputState> {
        &self.board_comment_input
    }

    fn on_close_detail(&mut self, cx: &mut Context<Self>) {
        self.state.board.select_card(None);
        cx.notify();
    }

    fn on_move_card(&mut self, card_id: String, to: CardStatus, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardMovePayload { card_id, to, reason: None };
            if let Ok(card) = client.call::<_, Card>("card.move", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.upsert_card(card);
                    cx.notify();
                });
            }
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

    fn on_toggle_gate_history(&mut self, cx: &mut Context<Self>) {
        self.state.board.expanded_gate_history = !self.state.board.expanded_gate_history;
        cx.notify();
    }

    fn on_open_evidence(&mut self, card_id: String, evidence_id: String, name: String, cx: &mut Context<Self>) {
        let Some(ep) = self.client.current_endpoint() else { return };
        let base = http_base_of(&ep.url);
        self.state.board.evidence_error = None;
        self.state.board.evidence_preview = None;
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let link = client
                .call::<_, EvidenceLink>("evidence.link", &EvidenceLinkPayload { card_id, evidence_id })
                .await;
            let outcome = match link {
                Ok(l) => {
                    let full_url = format!("{base}{}", l.path);
                    smol::unblock(move || fetch_bytes(&full_url)).await
                }
                Err(e) => Err(e.to_string()),
            };
            let _ = this.update(cx, |v, cx| {
                match outcome {
                    Ok(bytes) => v.state.board.evidence_preview = Some(EvidencePreview::from_bytes(name, bytes)),
                    Err(e) => v.state.board.evidence_error = Some(e),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_add_comment(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.board_comment_input.read(cx).value().to_string();
        if text.trim().is_empty() {
            return;
        }
        self.board_comment_input.update(cx, |s, cx| s.set_value("", window, cx));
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
}

impl ShellView {
    pub fn load_board(&self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(cards) = client.call::<_, Vec<Card>>("board.get", &BoardGetPayload::default()).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.cards = cards;
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
