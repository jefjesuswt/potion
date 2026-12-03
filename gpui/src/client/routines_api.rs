//! What the Routines page asks of the hub, as typed calls. `HubRoutinesApi` is the real one.
pub use super::api::Call;
use super::api::{hub_call, hub_send};
use super::ws::HubClient;
use crate::protocol::board_requests::{RoutineIdPayload, RoutineRunsPayload, RoutineSavePayload, RoutinesListPayload};
use crate::protocol::routine::{Routine, RoutineDraft, RoutineRun};
use std::sync::Arc;

pub trait RoutinesApi {
    fn list(&self) -> Call<Vec<Routine>>;
    /// Creates or updates (the draft has an id when it exists).
    fn save(&self, routine: RoutineDraft) -> Call<Routine>;
    fn delete(&self, routine_id: String) -> Call<()>;
    fn run(&self, routine_id: String) -> Call<RoutineRun>;
    fn runs(&self, routine_id: String, limit: u32) -> Call<Vec<RoutineRun>>;
}

pub struct HubRoutinesApi(pub Arc<HubClient>);

impl RoutinesApi for HubRoutinesApi {
    fn list(&self) -> Call<Vec<Routine>> {
        hub_call(&self.0, "routines.list", RoutinesListPayload::default())
    }
    fn save(&self, routine: RoutineDraft) -> Call<Routine> {
        hub_call(&self.0, "routine.save", RoutineSavePayload { routine })
    }
    fn delete(&self, routine_id: String) -> Call<()> {
        hub_send(&self.0, "routine.delete", RoutineIdPayload { routine_id })
    }
    fn run(&self, routine_id: String) -> Call<RoutineRun> {
        hub_call(&self.0, "routine.run", RoutineIdPayload { routine_id })
    }
    fn runs(&self, routine_id: String, limit: u32) -> Call<Vec<RoutineRun>> {
        hub_call(&self.0, "routine.runs", RoutineRunsPayload { routine_id, limit })
    }
}
