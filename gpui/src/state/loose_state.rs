//! Pure state for loose sessions without a persona (list, filters, read-only history).
use crate::protocol::loose::{LooseHistory, LooseRuntime, LooseRuntimeInfo, LooseSession};

/// State of the read-only loose session view (states 3 and 5).
#[derive(Debug, Clone)]
pub struct LooseReadState {
    pub session: LooseSession,
    pub history: Option<LooseHistory>,
    pub loading: bool,
    pub error: Option<String>,
    pub continuing: bool,
    pub continue_error: Option<String>,
    /// True after the user clicked "Just read" on a non-forkable session.
    pub read_only_dismissed: bool,
}

impl LooseReadState {
    pub fn new(session: LooseSession) -> Self {
        Self {
            session,
            history: None,
            loading: true,
            error: None,
            continuing: false,
            continue_error: None,
            read_only_dismissed: false,
        }
    }
}

/// State of the "Sessions" section (states 1, 2, 3, 5 and runtime list for state 6).
#[derive(Debug, Default)]
pub struct LooseSessionsState {
    pub runtimes: Vec<LooseRuntimeInfo>,
    pub runtimes_loaded: bool,
    pub sessions: Vec<LooseSession>,
    pub filter: Option<LooseRuntime>,
    /// A machine key (`""` = the hub's machine, else the node id), or `None` for all machines.
    pub machine_filter: Option<String>,
    pub loading: bool,
    pub error: Option<String>,
    pub reading: Option<LooseReadState>,
}

impl LooseSessionsState {
    /// Sessions visible under the current runtime filter (hub returns newest first).
    pub fn visible_sessions(&self) -> Vec<&LooseSession> {
        self.sessions
            .iter()
            .filter(|s| self.filter.is_none_or(|rt| s.runtime == rt))
            .filter(|s| self.machine_filter.as_deref().is_none_or(|k| s.node_id.as_deref().unwrap_or("") == k))
            .collect()
    }

    /// Sets the machine filter; the same machine again clears it back to all machines.
    pub fn set_machine_filter(&mut self, key: Option<String>) {
        self.machine_filter = if key.is_some() && self.machine_filter == key { None } else { key };
    }

    /// Sets the active runtime filter; clicking the same filter clears it back to All.
    pub fn set_filter(&mut self, filter: Option<LooseRuntime>) {
        self.filter = filter;
    }

    /// Opens a loose session in read-only mode, ready for `loose.history`.
    pub fn open_session(&mut self, session: LooseSession) {
        self.reading = Some(LooseReadState::new(session));
    }

    /// First installed runtime, used as default when opening "New session" (state 6).
    pub fn default_runtime(&self) -> Option<LooseRuntime> {
        self.runtimes.first().map(|r| r.runtime)
    }

    /// One filter per runtime: with nodes the hub lists each runtime once per machine that has it.
    pub fn filter_runtimes(&self) -> Vec<&LooseRuntimeInfo> {
        let mut seen = Vec::new();
        self.runtimes.iter().filter(|r| if seen.contains(&r.runtime) { false } else { seen.push(r.runtime); true }).collect()
    }

    /// Runtime info matching the current filter (or all installed runtimes when unfiltered),
    /// for listing searched locations in the empty state (state 2).
    pub fn searched_runtimes(&self) -> Vec<&LooseRuntimeInfo> {
        self.runtimes
            .iter()
            .filter(|r| self.filter.is_none_or(|rt| r.runtime == rt))
            .collect()
    }
}
