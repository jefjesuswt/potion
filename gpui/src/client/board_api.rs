//! What the Board asks of the hub, as typed calls instead of method names. The board view depends on
//! `BoardApi`; `HubBoardApi` is the real one over the WebSocket client, and tests can pass their own.
pub use super::api::Call;
use super::api::{hub_call, hub_send};
use super::ws::HubClient;
use crate::protocol::board::{Card, EvidenceLink};
use crate::protocol::board_requests::{
    BoardArchivedPayload, BoardGetPayload, CardArchivePayload, CardArenaDiscardPayload, CardArenaPromotePayload,
    CardArenaStartPayload, CardAssignPayload, CardCommentPayload, CardCreatePayload, CardMovePayload,
    CardRerunGatePayload, CardReviewPayload, EvidenceLinkPayload, VerdictSubmitPayload,
};
use crate::protocol::models::SessionSummary;
use crate::protocol::requests::SessionSendPayload;
use std::sync::Arc;

pub trait BoardApi {
    fn cards(&self) -> Call<Vec<Card>>;
    /// Only archived cards (the «Archived» view; the board hides them).
    fn archived(&self) -> Call<Vec<Card>>;
    fn create_card(&self, payload: CardCreatePayload) -> Call<Card>;
    fn move_card(&self, payload: CardMovePayload) -> Call<Card>;
    /// Archives a done card; returns it with `archived_at` set.
    fn archive_card(&self, payload: CardArchivePayload) -> Call<Card>;
    /// Unarchives back to done.
    fn unarchive_card(&self, payload: CardArchivePayload) -> Call<Card>;
    fn assign(&self, payload: CardAssignPayload) -> Call<Card>;
    fn comment(&self, payload: CardCommentPayload) -> Call<Card>;
    /// Starts a review session; the hub answers with that session.
    fn review(&self, payload: CardReviewPayload) -> Call<SessionSummary>;
    fn rerun_gate(&self, payload: CardRerunGatePayload) -> Call<Card>;
    fn start_arena(&self, payload: CardArenaStartPayload) -> Call<Card>;
    fn promote_attempt(&self, payload: CardArenaPromotePayload) -> Call<Card>;
    fn discard_arena(&self, payload: CardArenaDiscardPayload) -> Call<Card>;
    fn evidence_link(&self, payload: EvidenceLinkPayload) -> Call<EvidenceLink>;
    fn submit_verdict(&self, payload: VerdictSubmitPayload) -> Call<Card>;
    /// Queues a message in an agent's session (asking it to verify a card again).
    fn send_to_session(&self, payload: SessionSendPayload) -> Call<()>;
    /// `http(s)://host:port` of the paired hub, for evidence files; `None` when not paired.
    fn http_base(&self) -> Option<String>;
}

pub struct HubBoardApi(pub Arc<HubClient>);

impl BoardApi for HubBoardApi {
    fn cards(&self) -> Call<Vec<Card>> {
        hub_call(&self.0, "board.get", BoardGetPayload::default())
    }
    fn archived(&self) -> Call<Vec<Card>> {
        hub_call(&self.0, "board.archived", BoardArchivedPayload::default())
    }
    fn create_card(&self, payload: CardCreatePayload) -> Call<Card> {
        hub_call(&self.0, "card.create", payload)
    }
    fn move_card(&self, payload: CardMovePayload) -> Call<Card> {
        hub_call(&self.0, "card.move", payload)
    }
    fn archive_card(&self, payload: CardArchivePayload) -> Call<Card> {
        hub_call(&self.0, "card.archive", payload)
    }
    fn unarchive_card(&self, payload: CardArchivePayload) -> Call<Card> {
        hub_call(&self.0, "card.unarchive", payload)
    }
    fn assign(&self, payload: CardAssignPayload) -> Call<Card> {
        hub_call(&self.0, "card.assign", payload)
    }
    fn comment(&self, payload: CardCommentPayload) -> Call<Card> {
        hub_call(&self.0, "card.comment", payload)
    }
    fn review(&self, payload: CardReviewPayload) -> Call<SessionSummary> {
        hub_call(&self.0, "card.review", payload)
    }
    fn rerun_gate(&self, payload: CardRerunGatePayload) -> Call<Card> {
        hub_call(&self.0, "card.rerunGate", payload)
    }
    fn start_arena(&self, payload: CardArenaStartPayload) -> Call<Card> {
        hub_call(&self.0, "card.arena.start", payload)
    }
    fn promote_attempt(&self, payload: CardArenaPromotePayload) -> Call<Card> {
        hub_call(&self.0, "card.arena.promote", payload)
    }
    fn discard_arena(&self, payload: CardArenaDiscardPayload) -> Call<Card> {
        hub_call(&self.0, "card.arena.discard", payload)
    }
    fn evidence_link(&self, payload: EvidenceLinkPayload) -> Call<EvidenceLink> {
        hub_call(&self.0, "evidence.link", payload)
    }
    fn submit_verdict(&self, payload: VerdictSubmitPayload) -> Call<Card> {
        hub_call(&self.0, "verdict.submit", payload)
    }
    fn send_to_session(&self, payload: SessionSendPayload) -> Call<()> {
        hub_send(&self.0, "session.send", payload)
    }
    fn http_base(&self) -> Option<String> {
        self.0.current_endpoint().map(|ep| super::http::http_base_of(&ep.url))
    }
}
