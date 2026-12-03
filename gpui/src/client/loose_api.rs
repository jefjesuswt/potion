//! What the loose-sessions screens ask of the hub (`loose.*`), as typed calls.
pub use super::api::Call;
use super::api::hub_call;
use super::ws::HubClient;
use crate::protocol::loose::{
    LooseContinuePayload, LooseHistory, LooseHistoryPayload, LooseListPayload, LooseRuntimeInfo, LooseSession,
};
use crate::protocol::models::SessionSummary;
use std::sync::Arc;

pub trait LooseApi {
    /// Installed runtimes, where each one looks and whether it can copy a session.
    fn runtimes(&self) -> Call<Vec<LooseRuntimeInfo>>;
    fn list(&self) -> Call<Vec<LooseSession>>;
    fn history(&self, payload: LooseHistoryPayload) -> Call<LooseHistory>;
    /// Continues a session (in a copy or in place); the hub answers with the Potion session.
    fn continue_session(&self, payload: LooseContinuePayload) -> Call<SessionSummary>;
}

pub struct HubLooseApi(pub Arc<HubClient>);

impl LooseApi for HubLooseApi {
    fn runtimes(&self) -> Call<Vec<LooseRuntimeInfo>> {
        hub_call(&self.0, "loose.runtimes", serde_json::json!({}))
    }
    fn list(&self) -> Call<Vec<LooseSession>> {
        hub_call(&self.0, "loose.list", LooseListPayload::default())
    }
    fn history(&self, payload: LooseHistoryPayload) -> Call<LooseHistory> {
        hub_call(&self.0, "loose.history", payload)
    }
    fn continue_session(&self, payload: LooseContinuePayload) -> Call<SessionSummary> {
        hub_call(&self.0, "loose.continue", payload)
    }
}
