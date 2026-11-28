use crate::protocol::eval::EvalResult;
use crate::protocol::memory::{MemoryProposal, MemoryProposalStatus};
use crate::protocol::persona::PersonaProfile;
use crate::protocol::routine::{Routine, RoutineDraft, RoutineRun};
use crate::protocol::workspace::PairingInfo;
use std::collections::HashMap;

/// Phase 4 UI state: personas/evals, routines, memory inbox and settings.
#[derive(Debug, Default)]
pub struct Phase4State {
    pub editing_persona: Option<PersonaProfile>,
    pub creating_persona: bool,
    /// Editor: colour swatches instead of shapes, and the model list unfolded.
    pub persona_color_tab: bool,
    pub persona_models_open: bool,
    pub evals: Option<Vec<EvalResult>>,
    pub evals_loading: bool,
    pub evals_error: Option<String>,
    pub routines: Vec<Routine>,
    pub routine_runs: HashMap<String, Vec<RoutineRun>>,
    pub selected_routine_runs: Option<String>,
    pub editing_routine: Option<RoutineDraft>,
    pub routines_error: Option<String>,
    pub memory_proposals: Vec<MemoryProposal>,
    pub memory_error: Option<String>,
    pub user_profile: String,
    pub user_error: Option<String>,
    pub persona_profiles: HashMap<String, PersonaProfile>,
    pub knowledge_expanded: Option<String>,
    pub knowledge_loading: Option<String>,
    pub knowledge_memory_error: Option<String>,
    pub pairing_info: Option<PairingInfo>,
    pub pairing_error: Option<String>,
}

impl Phase4State {
    pub fn begin_evals(&mut self) {
        self.evals = None;
        self.evals_loading = true;
        self.evals_error = None;
    }

    pub fn set_evals(&mut self, list: Vec<EvalResult>) {
        self.evals = Some(list);
        self.evals_loading = false;
        self.evals_error = None;
    }

    pub fn fail_evals(&mut self, detail: String) {
        self.evals = None;
        self.evals_loading = false;
        self.evals_error = Some(detail);
    }

    pub fn clear_evals(&mut self) {
        self.evals = None;
        self.evals_loading = false;
        self.evals_error = None;
    }

    pub fn upsert_routine(&mut self, routine: Routine) {
        match self.routines.iter_mut().find(|r| r.id == routine.id) {
            Some(existing) => *existing = routine,
            None => self.routines.push(routine),
        }
        self.routines.sort_by(|a, b| a.name.cmp(&b.name));
    }

    pub fn remove_routine(&mut self, routine_id: &str) {
        self.routines.retain(|r| r.id != routine_id);
        self.routine_runs.remove(routine_id);
        if self.selected_routine_runs.as_deref() == Some(routine_id) {
            self.selected_routine_runs = None;
        }
        if self.editing_routine.as_ref().and_then(|r| r.id.as_deref()) == Some(routine_id) {
            self.editing_routine = None;
        }
    }

    pub fn set_routine_runs(&mut self, routine_id: String, runs: Vec<RoutineRun>) {
        self.routine_runs.insert(routine_id, runs);
    }

    pub fn upsert_routine_run(&mut self, run: RoutineRun) {
        let entry = self.routine_runs.entry(run.routine_id.clone()).or_default();
        match entry.iter_mut().find(|r| r.id == run.id) {
            Some(existing) => *existing = run,
            None => entry.insert(0, run),
        }
    }

    pub fn upsert_proposal(&mut self, proposal: MemoryProposal) {
        match self.memory_proposals.iter_mut().find(|p| p.id == proposal.id) {
            Some(existing) => *existing = proposal,
            None => self.memory_proposals.push(proposal),
        }
        self.memory_proposals.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    }

    pub fn pending_proposals(&self) -> impl Iterator<Item = &MemoryProposal> {
        self.memory_proposals
            .iter()
            .filter(|p| p.status == MemoryProposalStatus::Pending)
    }

    pub fn remove_proposal(&mut self, proposal_id: &str) {
        self.memory_proposals.retain(|p| p.id != proposal_id);
    }
}
