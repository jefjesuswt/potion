//! The Routines page: the routines, their recent runs, the open history and the draft in the editor.
use crate::protocol::routine::{Routine, RoutineDraft, RoutineRun};
use std::collections::HashMap;

#[derive(Debug, Default)]
pub struct RoutinesState {
    pub list: Vec<Routine>,
    pub runs: HashMap<String, Vec<RoutineRun>>,
    /// The routine whose history is open.
    pub selected_runs: Option<String>,
    pub editing: Option<RoutineDraft>,
    pub error: Option<String>,
}

impl RoutinesState {
    pub fn upsert(&mut self, routine: Routine) {
        match self.list.iter_mut().find(|r| r.id == routine.id) {
            Some(existing) => *existing = routine,
            None => self.list.push(routine),
        }
        self.list.sort_by(|a, b| a.name.cmp(&b.name));
    }

    pub fn remove(&mut self, routine_id: &str) {
        self.list.retain(|r| r.id != routine_id);
        self.runs.remove(routine_id);
        if self.selected_runs.as_deref() == Some(routine_id) {
            self.selected_runs = None;
        }
        if self.editing.as_ref().and_then(|r| r.id.as_deref()) == Some(routine_id) {
            self.editing = None;
        }
    }

    pub fn set_runs(&mut self, routine_id: String, runs: Vec<RoutineRun>) {
        self.runs.insert(routine_id, runs);
    }

    pub fn upsert_run(&mut self, run: RoutineRun) {
        let entry = self.runs.entry(run.routine_id.clone()).or_default();
        match entry.iter_mut().find(|r| r.id == run.id) {
            Some(existing) => *existing = run,
            None => entry.insert(0, run),
        }
    }
}
