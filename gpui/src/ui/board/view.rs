//! The Board as its own GPUI entity: it owns the cards, the board UI state, its text inputs and the
//! handlers, and talks to the hub through `BoardApi`. The shell hands it what it shows from elsewhere
//! (`BoardContext`), forwards `board.changed`, and listens to `BoardEvent` for what leaves the board.
use super::inputs::BoardInputs;
use super::render_board_area;
use crate::client::board_api::BoardApi;
use crate::protocol::board::{Card, CardStatus};
use crate::protocol::board_requests::CardMovePayload;
use crate::protocol::models::{PermissionRequest, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{can_direct_done, BoardState, MoveRejection};
use crate::state::questions_state::QuestionsState;
use gpui_kit::{Context, EventEmitter, IntoElement, Render, Window};
use std::rc::Rc;

/// What the board shows but doesn't own, handed over by the shell when it lays the board out (shared, not copied).
#[derive(Default)]
pub struct BoardContext {
    pub personas: Rc<Vec<PersonaSummary>>,
    pub sessions: Rc<Vec<SessionSummary>>,
    pub permissions: Rc<Vec<PermissionRequest>>,
    pub questions: Rc<QuestionsState>,
    pub width: f32,
    pub dark: bool,
    /// The open chat's folder and the newest folder: where a new card goes when no project is chosen.
    pub active_project: Option<String>,
    pub recent_project: Option<String>,
}

/// What the board asks of the rest of the app.
#[derive(Debug, Clone)]
pub enum BoardEvent {
    /// Open the chat of this session (a card's owner or an arena attempt).
    OpenSession(String),
    /// The hub started a session for the board (a review): show it in the sidebar.
    SessionStarted(SessionSummary),
}

pub struct BoardView {
    pub(super) api: Rc<dyn BoardApi>,
    pub state: BoardState,
    pub inputs: BoardInputs,
    pub(super) context: BoardContext,
}

impl EventEmitter<BoardEvent> for BoardView {}

impl BoardView {
    pub fn new(api: Rc<dyn BoardApi>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self { api, state: BoardState::default(), inputs: BoardInputs::new(window, cx), context: BoardContext::default() }
    }

    pub fn set_context(&mut self, context: BoardContext) {
        self.context = context;
    }

    /// Cards waiting for the user to confirm them (the sidebar badge).
    pub fn cards_to_confirm(&self) -> usize {
        self.state
            .cards
            .iter()
            .filter(|card| card.status == CardStatus::Verified || can_direct_done(card))
            .count()
    }

    pub fn set_cards(&mut self, cards: Vec<Card>, cx: &mut Context<Self>) {
        self.state.set_cards(cards);
        cx.notify();
    }

    /// `board.changed` from the hub.
    pub fn apply_card(&mut self, card: Card, cx: &mut Context<Self>) {
        self.state.upsert_card(card);
        cx.notify();
    }

    pub fn load(&mut self, cx: &mut Context<Self>) {
        let call = self.api.cards();
        cx.spawn(async move |this, cx| {
            if let Ok(cards) = call.await {
                let _ = this.update(cx, |v, cx| v.set_cards(cards, cx));
            }
        })
        .detach();
        let archived = self.api.archived();
        cx.spawn(async move |this, cx| {
            if let Ok(archived) = archived.await {
                let _ = this.update(cx, |v, cx| {
                    v.state.set_archived(archived);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    /// Replaces a card with the hub's answer to a call.
    pub(super) fn upsert_from(&self, call: crate::client::board_api::Call<Card>, cx: &mut Context<Self>) {
        cx.spawn(async move |this, cx| {
            if let Ok(card) = call.await {
                let _ = this.update(cx, |v, cx| v.apply_card(card, cx));
            }
        })
        .detach();
    }

    pub(super) fn send_card_move(&mut self, card_id: String, to: CardStatus, reason: Option<String>, cx: &mut Context<Self>) {
        self.state.move_rejection = None;
        let title = self.state.cards.iter().find(|c| c.id == card_id).map(|c| c.title.clone()).unwrap_or_default();
        cx.notify();
        let call = self.api.move_card(CardMovePayload { card_id, to, reason });
        cx.spawn(async move |this, cx| {
            let res = call.await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(card) => v.state.upsert_card(card),
                    Err(e) => v.state.move_rejection = Some(MoveRejection { card_title: title, to, message: e.to_string() }),
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl Render for BoardView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let ctx = &self.context;
        render_board_area(
            self,
            &self.state,
            &ctx.personas,
            &ctx.sessions,
            &ctx.permissions,
            &ctx.questions,
            ctx.width,
            ctx.dark,
            cx,
        )
    }
}
