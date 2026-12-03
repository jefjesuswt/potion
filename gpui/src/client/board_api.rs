//! What the Board asks of the hub, as typed calls instead of method names. The board view depends on
//! `BoardApi`; `HubBoardApi` is the real one over the WebSocket client, and tests can pass their own.
use super::ws::HubClient;
use super::HubError;
use crate::protocol::board::{Card, EvidenceLink};
use crate::protocol::board_requests::{
    BoardGetPayload, CardArenaDiscardPayload, CardArenaPromotePayload, CardArenaStartPayload, CardAssignPayload,
    CardCommentPayload, CardCreatePayload, CardMovePayload, CardRerunGatePayload, CardReviewPayload,
    EvidenceLinkPayload, VerdictSubmitPayload,
};
use crate::protocol::models::SessionSummary;
use crate::protocol::requests::SessionSendPayload;
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

/// One pending hub call.
pub type Call<T> = Pin<Box<dyn Future<Output = Result<T, HubError>>>>;

pub trait BoardApi {
    fn cards(&self) -> Call<Vec<Card>>;
    fn create_card(&self, payload: CardCreatePayload) -> Call<Card>;
    fn move_card(&self, payload: CardMovePayload) -> Call<Card>;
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

impl HubBoardApi {
    fn call<P: Serialize + 'static, R: DeserializeOwned + 'static>(&self, msg_type: &'static str, payload: P) -> Call<R> {
        let client = Arc::clone(&self.0);
        Box::pin(async move { client.call(msg_type, &payload).await })
    }
}

impl BoardApi for HubBoardApi {
    fn cards(&self) -> Call<Vec<Card>> {
        self.call("board.get", BoardGetPayload::default())
    }
    fn create_card(&self, payload: CardCreatePayload) -> Call<Card> {
        self.call("card.create", payload)
    }
    fn move_card(&self, payload: CardMovePayload) -> Call<Card> {
        self.call("card.move", payload)
    }
    fn assign(&self, payload: CardAssignPayload) -> Call<Card> {
        self.call("card.assign", payload)
    }
    fn comment(&self, payload: CardCommentPayload) -> Call<Card> {
        self.call("card.comment", payload)
    }
    fn review(&self, payload: CardReviewPayload) -> Call<SessionSummary> {
        self.call("card.review", payload)
    }
    fn rerun_gate(&self, payload: CardRerunGatePayload) -> Call<Card> {
        self.call("card.rerunGate", payload)
    }
    fn start_arena(&self, payload: CardArenaStartPayload) -> Call<Card> {
        self.call("card.arena.start", payload)
    }
    fn promote_attempt(&self, payload: CardArenaPromotePayload) -> Call<Card> {
        self.call("card.arena.promote", payload)
    }
    fn discard_arena(&self, payload: CardArenaDiscardPayload) -> Call<Card> {
        self.call("card.arena.discard", payload)
    }
    fn evidence_link(&self, payload: EvidenceLinkPayload) -> Call<EvidenceLink> {
        self.call("evidence.link", payload)
    }
    fn submit_verdict(&self, payload: VerdictSubmitPayload) -> Call<Card> {
        self.call("verdict.submit", payload)
    }
    fn send_to_session(&self, payload: SessionSendPayload) -> Call<()> {
        let call: Call<serde_json::Value> = self.call("session.send", payload);
        Box::pin(async move { call.await.map(|_| ()) })
    }
    fn http_base(&self) -> Option<String> {
        self.0.current_endpoint().map(|ep| super::http::http_base_of(&ep.url))
    }
}
