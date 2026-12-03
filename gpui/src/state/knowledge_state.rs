//! Settings → Knowledge: USER.md, each persona's MEMORY.md and the learnings (memory proposals) to review.
use crate::protocol::memory::{MemoryProposal, MemoryProposalStatus};
use crate::protocol::persona::PersonaProfile;
use std::collections::HashMap;

#[derive(Debug, Default)]
pub struct KnowledgeState {
    pub proposals: Vec<MemoryProposal>,
    pub proposals_error: Option<String>,
    pub user_profile: String,
    pub user_error: Option<String>,
    /// Profiles loaded with `persona.get`, by persona id.
    pub profiles: HashMap<String, PersonaProfile>,
    /// The persona whose MEMORY.md is unfolded, and the one still loading.
    pub expanded: Option<String>,
    pub loading: Option<String>,
    pub memory_error: Option<String>,
}

impl KnowledgeState {
    pub fn upsert_proposal(&mut self, proposal: MemoryProposal) {
        match self.proposals.iter_mut().find(|p| p.id == proposal.id) {
            Some(existing) => *existing = proposal,
            None => self.proposals.push(proposal),
        }
        self.proposals.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    }

    pub fn pending_proposals(&self) -> impl Iterator<Item = &MemoryProposal> {
        self.proposals.iter().filter(|p| p.status == MemoryProposalStatus::Pending)
    }

    pub fn remove_proposal(&mut self, proposal_id: &str) {
        self.proposals.retain(|p| p.id != proposal_id);
    }
}
