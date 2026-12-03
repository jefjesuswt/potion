//! Pure session activity calculation (`docs/features/mascotas-animadas.md`).
//! Determines whether a running session is thinking, writing or using a tool (reading/editing/running),
//! and triggers the brief `Done` celebration on `turn_end` before settling back to `Idle`.
use crate::protocol::models::SessionState;
use crate::protocol::session::{SessionEvent, SessionEventEnvelope, TurnOutcome};

/// How long a finalized `text` event keeps the mascot in `Writing` (ms).
pub const WRITING_WINDOW_MS: i64 = 1_500;
/// How long a successful `turn_end` keeps the mascot in `Done` (hop + sparkles) before returning to `Idle`.
pub const DONE_WINDOW_MS: i64 = 2_200;

/// Nuance of `SessionActivity::Working` based on the active tool name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum WorkKind {
    /// Read, Grep, Glob, WebFetch, WebSearch.
    Reading,
    /// Edit, Write, MultiEdit, NotebookEdit.
    Editing,
    /// Bash and every other tool.
    Running,
}

impl WorkKind {
    pub fn classify(tool_name: &str) -> Self {
        match tool_name {
            "Read" | "Grep" | "Glob" | "WebFetch" | "WebSearch"
            | "read" | "grep" | "glob" | "web_fetch" | "web_search" | "webfetch" | "websearch" => {
                Self::Reading
            }
            "Edit" | "Write" | "MultiEdit" | "NotebookEdit"
            | "edit" | "write" | "multi_edit" | "notebook_edit" | "multiedit" | "notebookedit" => {
                Self::Editing
            }
            _ => Self::Running,
        }
    }

    pub fn tag(self) -> &'static str {
        match self {
            Self::Reading => "reading",
            Self::Editing => "editing",
            Self::Running => "running",
        }
    }
}

/// High-level mascot activity derived from a session's state, pending prompts and events.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SessionActivity {
    Idle,
    Starting,
    Thinking,
    Writing,
    Working(WorkKind),
    WaitingPermission,
    Done,
    Error,
    Stopped,
}

impl SessionActivity {
    /// Machine-readable value exposed on the `mascot_activity` test tag.
    pub fn tag(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Starting => "starting",
            Self::Thinking => "thinking",
            Self::Writing => "writing",
            Self::Working(WorkKind::Reading) => "working:reading",
            Self::Working(WorkKind::Editing) => "working:editing",
            Self::Working(WorkKind::Running) => "working:running",
            Self::WaitingPermission => "waiting_permission",
            Self::Done => "done",
            Self::Error => "error",
            Self::Stopped => "stopped",
        }
    }

    /// Priority when summarising several sessions of one persona in the sidebar.
    pub fn headline_priority(self) -> u8 {
        match self {
            Self::WaitingPermission => 5,
            Self::Working(_) | Self::Writing | Self::Thinking => 4,
            Self::Starting => 3,
            Self::Done => 2,
            Self::Error => 1,
            Self::Idle | Self::Stopped => 0,
        }
    }
}

/// Incremental fold of a session's events needed to resolve [`SessionActivity`].
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ActivityTracker {
    open_tools: Vec<(String, String)>,
    last_text_delta_ms: Option<i64>,
    last_text_ms: Option<i64>,
    last_turn_end: Option<(TurnOutcome, i64)>,
    last_seq: i64,
}

impl ActivityTracker {
    /// Applies one event using `ts` (epoch ms). Deduplicates when `seq` is present and already seen.
    pub fn apply(&mut self, seq: Option<i64>, ts: i64, event: &SessionEvent) {
        if let Some(s) = seq {
            if s <= self.last_seq {
                return;
            }
            self.last_seq = s;
        }
        match event {
            SessionEvent::UserMessage { .. } => {
                self.open_tools.clear();
                self.last_text_delta_ms = None;
                self.last_text_ms = None;
                self.last_turn_end = None;
            }
            SessionEvent::TextDelta { .. } => {
                self.last_text_delta_ms = Some(ts);
                self.last_turn_end = None;
            }
            SessionEvent::Text { .. } => {
                self.last_text_ms = Some(ts);
                self.last_text_delta_ms = None;
                self.last_turn_end = None;
            }
            SessionEvent::ToolUse { tool_use_id, name, .. } => {
                if !self.open_tools.iter().any(|(id, _)| id == tool_use_id) {
                    self.open_tools.push((tool_use_id.clone(), name.clone()));
                }
                self.last_turn_end = None;
            }
            SessionEvent::ToolResult { tool_use_id, .. } => {
                self.open_tools.retain(|(id, _)| id != tool_use_id);
                if self.open_tools.is_empty() {
                    self.last_text_delta_ms = None;
                    self.last_text_ms = None;
                }
            }
            SessionEvent::TurnEnd { outcome, .. } => {
                self.open_tools.clear();
                self.last_text_delta_ms = None;
                self.last_text_ms = None;
                self.last_turn_end = Some((*outcome, ts));
            }
            SessionEvent::RuntimeError { .. } => {
                self.open_tools.clear();
                self.last_text_delta_ms = None;
                self.last_text_ms = None;
            }
        }
    }

    pub fn apply_all(&mut self, envs: &[SessionEventEnvelope]) {
        for env in envs {
            self.apply(env.seq, env.ts, &env.event);
        }
    }

    /// Resolves the current activity at `now_ms` (epoch ms).
    pub fn resolve(
        &self,
        state: SessionState,
        waiting_for_user: bool,
        now_ms: i64,
    ) -> SessionActivity {
        if waiting_for_user || state == SessionState::WaitingPermission {
            return SessionActivity::WaitingPermission;
        }
        match state {
            SessionState::Queued => SessionActivity::Idle,
            SessionState::Starting => SessionActivity::Starting,
            SessionState::Error => SessionActivity::Error,
            SessionState::Stopped => SessionActivity::Stopped,
            SessionState::Idle => {
                if self.is_recently_done(now_ms) {
                    SessionActivity::Done
                } else {
                    SessionActivity::Idle
                }
            }
            SessionState::Running => {
                if self.is_recently_done(now_ms) {
                    return SessionActivity::Done;
                }
                if let Some((_, tool_name)) = self.open_tools.last() {
                    return SessionActivity::Working(WorkKind::classify(tool_name));
                }
                if self.last_text_delta_ms.is_some()
                    || self
                        .last_text_ms
                        .is_some_and(|t| now_ms >= t && now_ms - t < WRITING_WINDOW_MS)
                {
                    return SessionActivity::Writing;
                }
                SessionActivity::Thinking
            }
            SessionState::WaitingPermission => SessionActivity::WaitingPermission,
        }
    }

    fn is_recently_done(&self, now_ms: i64) -> bool {
        matches!(
            self.last_turn_end,
            Some((TurnOutcome::Success, ts)) if now_ms >= ts && now_ms - ts < DONE_WINDOW_MS
        )
    }
}

/// Pure function computing [`SessionActivity`] from a session state, its event sequence and `now_ms`.
pub fn session_activity(
    state: SessionState,
    events: &[SessionEventEnvelope],
    waiting_for_user: bool,
    now_ms: i64,
) -> SessionActivity {
    let mut tracker = ActivityTracker::default();
    tracker.apply_all(events);
    tracker.resolve(state, waiting_for_user, now_ms)
}
