//! What the debate screens ask of the hub, as typed calls. Every call answers with the updated debate.
pub use super::api::Call;
use super::api::hub_call;
use super::ws::HubClient;
use crate::protocol::board_requests::{
    DebateClosePayload, DebateOutcomeRedraftPayload, DebateOutcomeResolvePayload, DebateOutcomeUpdatePayload,
    DebateStartPayload, DebateSteerPayload,
};
use crate::protocol::debate::Debate;
use std::sync::Arc;

pub trait DebatesApi {
    fn start(&self, payload: DebateStartPayload) -> Call<Debate>;
    fn close(&self, payload: DebateClosePayload) -> Call<Debate>;
    fn steer(&self, payload: DebateSteerPayload) -> Call<Debate>;
    fn redraft_outcome(&self, payload: DebateOutcomeRedraftPayload) -> Call<Debate>;
    fn update_outcome(&self, payload: DebateOutcomeUpdatePayload) -> Call<Debate>;
    fn resolve_outcome(&self, payload: DebateOutcomeResolvePayload) -> Call<Debate>;
}

pub struct HubDebatesApi(pub Arc<HubClient>);

impl DebatesApi for HubDebatesApi {
    fn start(&self, payload: DebateStartPayload) -> Call<Debate> {
        hub_call(&self.0, "debate.start", payload)
    }
    fn close(&self, payload: DebateClosePayload) -> Call<Debate> {
        hub_call(&self.0, "debate.close", payload)
    }
    fn steer(&self, payload: DebateSteerPayload) -> Call<Debate> {
        hub_call(&self.0, "debate.steer", payload)
    }
    fn redraft_outcome(&self, payload: DebateOutcomeRedraftPayload) -> Call<Debate> {
        hub_call(&self.0, "debate.outcome.redraft", payload)
    }
    fn update_outcome(&self, payload: DebateOutcomeUpdatePayload) -> Call<Debate> {
        hub_call(&self.0, "debate.outcome.update", payload)
    }
    fn resolve_outcome(&self, payload: DebateOutcomeResolvePayload) -> Call<Debate> {
        hub_call(&self.0, "debate.outcome.resolve", payload)
    }
}
