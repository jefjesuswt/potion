//! What Settings asks of the hub besides persona profiles: USER.md, the learnings to review
//! (`memory.*`), the phone pairing PIN and the machines (`node.*`), as typed calls.
pub use super::api::Call;
use super::api::{hub_call, hub_send};
use super::ws::HubClient;
use crate::protocol::board_requests::{MemoryProposalResolvePayload, MemoryProposalsListPayload, MemoryReflectPayload};
use crate::protocol::nodes::{NodePairInfo, NodeRemovePayload};
use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision, MemoryProposalStatus};
use crate::protocol::persona::UserProfile;
use crate::protocol::workspace::PairingInfo;
use std::sync::Arc;

pub trait SettingsApi {
    fn user_profile(&self) -> Call<UserProfile>;
    fn save_user_profile(&self, text: String) -> Call<()>;
    /// Learnings still waiting for a decision.
    fn pending_proposals(&self) -> Call<Vec<MemoryProposal>>;
    fn resolve_proposal(&self, proposal_id: String, decision: MemoryProposalDecision) -> Call<MemoryProposal>;
    /// Looks for learnings in a session.
    fn reflect(&self, session_id: String) -> Call<Vec<MemoryProposal>>;
    fn pairing_info(&self) -> Call<PairingInfo>;
    /// This app's token for the hub it's paired with (for the phone QR).
    fn token(&self) -> Option<String>;
    /// A PIN to pair another computer as a node (`node.pair.create`).
    fn node_pair_create(&self) -> Call<NodePairInfo>;
    /// Revokes a node's token and drops its connection (`node.remove`).
    fn node_remove(&self, node_id: String) -> Call<()>;
}

pub struct HubSettingsApi(pub Arc<HubClient>);

impl SettingsApi for HubSettingsApi {
    fn user_profile(&self) -> Call<UserProfile> {
        hub_call(&self.0, "user.get", serde_json::json!({}))
    }
    fn save_user_profile(&self, text: String) -> Call<()> {
        hub_send(&self.0, "user.save", UserProfile { text })
    }
    fn pending_proposals(&self) -> Call<Vec<MemoryProposal>> {
        let payload = MemoryProposalsListPayload { persona_id: None, status: Some(MemoryProposalStatus::Pending) };
        hub_call(&self.0, "memory.proposals.list", payload)
    }
    fn resolve_proposal(&self, proposal_id: String, decision: MemoryProposalDecision) -> Call<MemoryProposal> {
        hub_call(&self.0, "memory.proposal.resolve", MemoryProposalResolvePayload { proposal_id, decision })
    }
    fn reflect(&self, session_id: String) -> Call<Vec<MemoryProposal>> {
        hub_call(&self.0, "memory.reflect", MemoryReflectPayload { session_id })
    }
    fn pairing_info(&self) -> Call<PairingInfo> {
        hub_call(&self.0, "pairing.info", serde_json::json!({}))
    }
    fn token(&self) -> Option<String> {
        self.0.current_endpoint().map(|ep| ep.token)
    }
    fn node_pair_create(&self) -> Call<NodePairInfo> {
        hub_call(&self.0, "node.pair.create", serde_json::json!({}))
    }
    fn node_remove(&self, node_id: String) -> Call<()> {
        hub_send(&self.0, "node.remove", NodeRemovePayload { node_id })
    }
}
