//! ShellView handlers for Board-level actions (filters, card creation, selection, move, load).
use crate::protocol::board::{Card, CardStatus};
use crate::protocol::board_requests::{BoardGetPayload, CardCreatePayload, CardMovePayload};
use crate::state::app_state::AppRoute;
use crate::state::board_state::{BoardFilter, MoveRejection};
use crate::ui::board::tile::CardTileHost;
use crate::ui::board::BoardHost;
use crate::ui::shell::ShellView;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl BoardHost for ShellView {
    fn on_set_board_filter(&mut self, filter: BoardFilter, cx: &mut Context<Self>) {
        self.state.board.filter = filter;
        cx.notify();
    }

    fn on_set_project_filter(&mut self, project: Option<String>, cx: &mut Context<Self>) {
        self.state.board.project_filter = project;
        cx.notify();
    }

    fn on_dismiss_move_rejection(&mut self, cx: &mut Context<Self>) {
        self.state.board.move_rejection = None;
        cx.notify();
    }

    fn on_refresh_board(&mut self, cx: &mut Context<Self>) {
        self.load_board(cx);
    }

    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.board.creating_card = open;
        if open && self.state.board.new_card_project.is_none() {
            self.state.board.new_card_project = self.state.board.project_filter.clone();
        }
        cx.notify();
    }

    fn on_select_new_card_project(&mut self, dir: String, cx: &mut Context<Self>) {
        self.state.board.new_card_project = Some(dir);
        cx.notify();
    }

    fn on_create_card(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let title = self.board_inputs.title.read(cx).value().to_string();
        if title.trim().is_empty() {
            return;
        }
        let body = self.board_inputs.body.read(cx).value().to_string();
        let project_dir = self
            .state
            .board
            .new_card_project
            .clone()
            .or_else(|| self.state.board.project_filter.clone())
            .or_else(|| self.state.active_session().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()))
            .or_else(|| self.state.board.cards.first().map(|c| c.project_dir.clone()))
            .or_else(|| self.state.recent_folders().into_iter().next())
            .unwrap_or_else(|| ".".to_string());
        self.board_inputs.title.update(cx, |s, cx| s.set_value("", window, cx));
        self.board_inputs.body.update(cx, |s, cx| s.set_value("", window, cx));
        self.state.board.creating_card = false;
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardCreatePayload { project_dir, title, body, feature: None };
            if let Ok(card) = client.call::<_, Card>("card.create", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    let id = card.id.clone();
                    v.state.board.upsert_card(card);
                    v.state.board.select_card(Some(id));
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
        self.state.board.move_rejection = None;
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

impl ShellView {
    pub fn send_card_move(
        &mut self,
        card_id: String,
        to: CardStatus,
        reason: Option<String>,
        cx: &mut Context<Self>,
    ) {
        self.state.board.move_rejection = None;
        let title = self
            .state
            .board
            .cards
            .iter()
            .find(|c| c.id == card_id)
            .map(|c| c.title.clone())
            .unwrap_or_default();
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = CardMovePayload { card_id, to, reason };
            let res = client.call::<_, Card>("card.move", &payload).await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(card) => v.state.board.upsert_card(card),
                    Err(e) => {
                        v.state.board.move_rejection = Some(MoveRejection {
                            card_title: title,
                            to,
                            message: e.to_string(),
                        });
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn load_board(&self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(cards) = client.call::<_, Vec<Card>>("board.get", &BoardGetPayload::default()).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.board.set_cards(cards);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
